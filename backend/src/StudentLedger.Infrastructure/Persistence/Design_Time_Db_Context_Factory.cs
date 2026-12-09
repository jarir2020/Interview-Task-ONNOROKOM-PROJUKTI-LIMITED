using System;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace StudentLedger.Infrastructure.Persistence;

public class Design_Time_Db_Context_Factory : IDesignTimeDbContextFactory<Student_Ledger_Db_Context>
{
    public Student_Ledger_Db_Context CreateDbContext(string[] args)
    {
        string? postgres_env = Environment.GetEnvironmentVariable("POSTGRES_CONNECTION");
        string connection_string = string.IsNullOrWhiteSpace(postgres_env)
            ? "Host=127.0.0.1;Port=5432;Database=student_ledger;Username=student_ledger;Password=student_ledger_dev"
            : postgres_env;

        DbContextOptionsBuilder<Student_Ledger_Db_Context> builder = new DbContextOptionsBuilder<Student_Ledger_Db_Context>();
        builder.UseNpgsql(connection_string, npgsql =>
        {
            npgsql.MigrationsAssembly(typeof(Student_Ledger_Db_Context).Assembly.FullName);
        });

        return new Student_Ledger_Db_Context(builder.Options);
    }
}
