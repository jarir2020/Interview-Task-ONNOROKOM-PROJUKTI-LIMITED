using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading.Tasks;
using StudentLedger.Application.DTOs;

namespace StudentLedger.Tests.Integration;

[Collection("PostgresRedis")]
public class Concurrency_And_Multi_Instance_Tests : IAsyncLifetime
{
    private readonly Ledger_Test_Fixture fixture;
    private Ledger_App_Factory instance_1 = null!;
    private Ledger_App_Factory instance_2 = null!;
    private HttpClient client_1 = null!;
    private HttpClient client_2 = null!;

    public Concurrency_And_Multi_Instance_Tests(Ledger_Test_Fixture fixture)
    {
        this.fixture = fixture;
    }

    public async Task InitializeAsync()
    {
        await this.fixture.reset_state_async();
        this.instance_1 = this.fixture.create_factory();
        this.instance_2 = this.fixture.create_factory();

        // Boot two independent app instances concurrently to verify advisory-locked migrations too.
        this.client_1 = this.instance_1.CreateClient();
        this.client_2 = this.instance_2.CreateClient();

        Task<HttpResponseMessage> health_1 = this.client_1.GetAsync("/health");
        Task<HttpResponseMessage> health_2 = this.client_2.GetAsync("/health");
        HttpResponseMessage[] health_results = await Task.WhenAll(health_1, health_2);

        Assert.Equal(HttpStatusCode.OK, health_results[0].StatusCode);
        Assert.Equal(HttpStatusCode.OK, health_results[1].StatusCode);
    }

    public Task DisposeAsync()
    {
        this.client_1.Dispose();
        this.client_2.Dispose();
        this.instance_1.Dispose();
        this.instance_2.Dispose();
        return Task.CompletedTask;
    }

    [Fact]
    public async Task concurrent_payments_across_two_instances_never_overpay_and_never_gap_receipts()
    {
        Branch_Response branch = await create_branch_async(this.client_1, "Dhaka Concurrent");
        Program_Response program = await create_program_async(this.client_1, "Fullstack", 5000);
        Student_Detail_Response student = await enroll_student_async(
            this.client_1,
            "Concurrent Student",
            "01799000001",
            branch.id,
            program.id,
            program.courses[0].id);

        // Total due is 5000. Fire 12 concurrent 1000-Tk payments split across instance_1 and instance_2.
        List<Task<HttpResponseMessage>> tasks = new List<Task<HttpResponseMessage>>();
        for (int index = 0; index < 12; index++)
        {
            HttpClient target_client = index % 2 == 0 ? this.client_1 : this.client_2;
            Task<HttpResponseMessage> call = target_client.PostAsJsonAsync(
                $"/students/{student.id}/payments",
                new Create_Payment_Request { branch_id = branch.id, amount = 1000 },
                Ledger_Test_Fixture.json_options);
            tasks.Add(call);
        }

        HttpResponseMessage[] responses = await Task.WhenAll(tasks);

        int created_count = 0;
        int overpay_count = 0;
        List<string> receipt_numbers = new List<string>();

        foreach (HttpResponseMessage response in responses)
        {
            if (response.StatusCode == HttpStatusCode.Created)
            {
                created_count += 1;
                Record_Payment_Response? payload = await response.Content.ReadFromJsonAsync<Record_Payment_Response>(
                    Ledger_Test_Fixture.json_options);
                Assert.NotNull(payload);
                receipt_numbers.Add(payload.payment.receipt_number);
            }
            else if (response.StatusCode == HttpStatusCode.UnprocessableEntity)
            {
                overpay_count += 1;
            }
            else
            {
                string body = await response.Content.ReadAsStringAsync();
                Assert.Fail($"Unexpected status code {response.StatusCode}: {body}");
            }
        }

        Assert.Equal(5, created_count);
        Assert.Equal(7, overpay_count);

        receipt_numbers.Sort(StringComparer.Ordinal);
        Assert.Equal(new List<string>
        {
            $"{branch.code}0000001",
            $"{branch.code}0000002",
            $"{branch.code}0000003",
            $"{branch.code}0000004",
            $"{branch.code}0000005"
        }, receipt_numbers);

        Student_Detail_Response? ledger = await this.client_2.GetFromJsonAsync<Student_Detail_Response>(
            $"/students/{student.id}",
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(ledger);
        Assert.Equal(5000, ledger.total_paid);
        Assert.Equal(0, ledger.due);
    }

    [Fact]
    public async Task concurrent_payment_and_reversal_on_same_student_are_serialized_cleanly()
    {
        Branch_Response branch = await create_branch_async(this.client_1, "Rajshahi");
        Program_Response program = await create_program_async(this.client_1, "DevOps", 3000);
        Student_Detail_Response student = await enroll_student_async(
            this.client_1,
            "Race Condition Student",
            "01799000002",
            branch.id,
            program.id,
            program.courses[0].id);

        HttpResponseMessage initial_resp = await this.client_1.PostAsJsonAsync(
            $"/students/{student.id}/payments",
            new Create_Payment_Request { branch_id = branch.id, amount = 2000 },
            Ledger_Test_Fixture.json_options);
        initial_resp.EnsureSuccessStatusCode();
        Record_Payment_Response? initial_payment = await initial_resp.Content.ReadFromJsonAsync<Record_Payment_Response>(
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(initial_payment);

        // Simultaneously fire 6 duplicate reversals across both instances AND 3 new payments of 1500 Tk.
        List<Task<HttpResponseMessage>> reversal_tasks = new List<Task<HttpResponseMessage>>();
        List<Task<HttpResponseMessage>> payment_tasks = new List<Task<HttpResponseMessage>>();

        for (int index = 0; index < 6; index++)
        {
            HttpClient target = index % 2 == 0 ? this.client_1 : this.client_2;
            reversal_tasks.Add(target.PostAsJsonAsync(
                $"/payments/{initial_payment.payment.id}/reversal",
                new Reverse_Payment_Request { reason = "Concurrent reversal test", branch_id = branch.id },
                Ledger_Test_Fixture.json_options));
        }

        for (int index = 0; index < 3; index++)
        {
            HttpClient target = index % 2 == 0 ? this.client_2 : this.client_1;
            payment_tasks.Add(target.PostAsJsonAsync(
                $"/students/{student.id}/payments",
                new Create_Payment_Request { branch_id = branch.id, amount = 1500 },
                Ledger_Test_Fixture.json_options));
        }

        Task<HttpResponseMessage[]> all_reversals_task = Task.WhenAll(reversal_tasks);
        Task<HttpResponseMessage[]> all_payments_task = Task.WhenAll(payment_tasks);
        await Task.WhenAll(all_reversals_task, all_payments_task);

        HttpResponseMessage[] reversal_responses = await all_reversals_task;

        int reversal_ok = 0;
        int reversal_conflict = 0;
        foreach (HttpResponseMessage response in reversal_responses)
        {
            HttpStatusCode status = response.StatusCode;
            if (status == HttpStatusCode.OK)
            {
                reversal_ok += 1;
            }
            else if (status == HttpStatusCode.Conflict)
            {
                reversal_conflict += 1;
            }
            else
            {
                Assert.Fail($"Unexpected reversal status {status}");
            }
        }

        Assert.Equal(1, reversal_ok);
        Assert.Equal(5, reversal_conflict);

        Student_Detail_Response? final_ledger = await this.client_1.GetFromJsonAsync<Student_Detail_Response>(
            $"/students/{student.id}",
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(final_ledger);
        Assert.True(final_ledger.due >= 0);

        long computed_paid = 0;
        foreach (Payment_Item_Response item in final_ledger.payments)
        {
            if (!item.is_reversed)
            {
                computed_paid += item.amount;
            }
        }

        Assert.Equal(computed_paid, final_ledger.total_paid);
        Assert.Equal(3000 - computed_paid, final_ledger.due);
    }

    [Fact]
    public async Task high_concurrency_mixed_valid_and_failing_payments_across_branches_produce_zero_gaps()
    {
        Branch_Response branch_1 = await create_branch_async(this.client_1, "Branch One");
        Branch_Response branch_2 = await create_branch_async(this.client_2, "Branch Two");
        Program_Response program = await create_program_async(this.client_1, "Data Engineering", 10000);

        List<Student_Detail_Response> students_branch_1 = new List<Student_Detail_Response>();
        List<Student_Detail_Response> students_branch_2 = new List<Student_Detail_Response>();

        for (int index = 0; index < 5; index++)
        {
            students_branch_1.Add(await enroll_student_async(
                this.client_1,
                $"Student B1-{index}",
                $"017000001{index}",
                branch_1.id,
                program.id,
                program.courses[0].id));

            students_branch_2.Add(await enroll_student_async(
                this.client_2,
                $"Student B2-{index}",
                $"017000002{index}",
                branch_2.id,
                program.id,
                program.courses[0].id));
        }

        // Fire 60 concurrent payments across both instances & both branches:
        // 40 valid 1000-Tk payments + 20 intentional overpayments (50000 Tk -> 422)
        List<Task<HttpResponseMessage>> tasks = new List<Task<HttpResponseMessage>>();
        for (int i = 0; i < 60; i++)
        {
            bool is_branch_1 = i % 2 == 0;
            Branch_Response target_branch = is_branch_1 ? branch_1 : branch_2;
            List<Student_Detail_Response> target_students = is_branch_1 ? students_branch_1 : students_branch_2;
            Student_Detail_Response target_student = target_students[i % target_students.Count];
            HttpClient target_client = (i / 2) % 2 == 0 ? this.client_1 : this.client_2;

            bool should_overpay = i % 3 == 0;
            long amount = should_overpay ? 50000 : 1000;

            tasks.Add(target_client.PostAsJsonAsync(
                $"/students/{target_student.id}/payments",
                new Create_Payment_Request { branch_id = target_branch.id, amount = amount },
                Ledger_Test_Fixture.json_options));
        }

        HttpResponseMessage[] responses = await Task.WhenAll(tasks);

        List<string> receipts_b1 = new List<string>();
        List<string> receipts_b2 = new List<string>();

        foreach (HttpResponseMessage response in responses)
        {
            if (response.StatusCode == HttpStatusCode.Created)
            {
                Record_Payment_Response? payload = await response.Content.ReadFromJsonAsync<Record_Payment_Response>(
                    Ledger_Test_Fixture.json_options);
                Assert.NotNull(payload);
                Assert.Equal(10, payload.payment.receipt_number.Length);

                if (payload.payment.branch_id == branch_1.id)
                {
                    receipts_b1.Add(payload.payment.receipt_number);
                }
                else if (payload.payment.branch_id == branch_2.id)
                {
                    receipts_b2.Add(payload.payment.receipt_number);
                }
                else
                {
                    Assert.Fail("Unexpected branch_id on payment.");
                }
            }
            else if (response.StatusCode != HttpStatusCode.UnprocessableEntity)
            {
                string body = await response.Content.ReadAsStringAsync();
                Assert.Fail($"Unexpected status code {response.StatusCode}: {body}");
            }
        }

        assert_contiguous_receipts(branch_1.code, receipts_b1);
        assert_contiguous_receipts(branch_2.code, receipts_b2);
    }

    private static void assert_contiguous_receipts(string branch_code, List<string> receipts)
    {
        Assert.NotEmpty(receipts);

        List<long> sequences = new List<long>();
        foreach (string receipt in receipts)
        {
            Assert.Equal(10, receipt.Length);
            Assert.StartsWith(branch_code, receipt, StringComparison.Ordinal);
            long sequence = long.Parse(receipt.Substring(3));
            sequences.Add(sequence);
        }

        sequences.Sort();
        for (int index = 0; index < sequences.Count; index++)
        {
            Assert.Equal(index + 1L, sequences[index]);
        }
    }

    private static async Task<Branch_Response> create_branch_async(HttpClient client, string name)
    {
        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/branches",
            new Create_Branch_Request { name = name },
            Ledger_Test_Fixture.json_options);
        response.EnsureSuccessStatusCode();
        Branch_Response? branch = await response.Content.ReadFromJsonAsync<Branch_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(branch);
        return branch;
    }

    private static async Task<Program_Response> create_program_async(HttpClient client, string name, long fee)
    {
        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/programs",
            new Create_Program_Request
            {
                name = name,
                courses = new List<Create_Course_Input> { new Create_Course_Input { name = "Core", fee = fee } }
            },
            Ledger_Test_Fixture.json_options);
        response.EnsureSuccessStatusCode();
        Program_Response? program = await response.Content.ReadFromJsonAsync<Program_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(program);
        return program;
    }

    private static async Task<Student_Detail_Response> enroll_student_async(
        HttpClient client,
        string name,
        string mobile,
        Guid branch_id,
        Guid program_id,
        Guid course_id)
    {
        HttpResponseMessage response = await client.PostAsJsonAsync(
            "/students",
            new Create_Student_Request
            {
                name = name,
                mobile = mobile,
                branch_id = branch_id,
                program_id = program_id,
                course_ids = new List<Guid> { course_id },
                discount_percent = 0m
            },
            Ledger_Test_Fixture.json_options);
        response.EnsureSuccessStatusCode();
        Student_Detail_Response? student = await response.Content.ReadFromJsonAsync<Student_Detail_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(student);
        return student;
    }
}
