using Microsoft.EntityFrameworkCore;
using StudentLedger.Domain.Entities;

namespace StudentLedger.Infrastructure.Persistence;

public class Student_Ledger_Db_Context : DbContext
{
    public DbSet<Branch_Entity> branches => Set<Branch_Entity>();
    public DbSet<Branch_Receipt_Counter_Entity> branch_receipt_counters => Set<Branch_Receipt_Counter_Entity>();
    public DbSet<Program_Entity> programs => Set<Program_Entity>();
    public DbSet<Course_Entity> courses => Set<Course_Entity>();
    public DbSet<Student_Entity> students => Set<Student_Entity>();
    public DbSet<Enrollment_Course_Entity> enrollment_courses => Set<Enrollment_Course_Entity>();
    public DbSet<Payment_Entity> payments => Set<Payment_Entity>();
    public DbSet<Idempotency_Record_Entity> idempotency_records => Set<Idempotency_Record_Entity>();

    public Student_Ledger_Db_Context(DbContextOptions<Student_Ledger_Db_Context> options) : base(options)
    {
    }

    protected override void OnModelCreating(ModelBuilder model_builder)
    {
        configure_branches(model_builder);
        configure_branch_receipt_counters(model_builder);
        configure_programs(model_builder);
        configure_courses(model_builder);
        configure_students(model_builder);
        configure_enrollment_courses(model_builder);
        configure_payments(model_builder);
        configure_idempotency_records(model_builder);
    }

    private static void configure_branches(ModelBuilder model_builder)
    {
        model_builder.Entity<Branch_Entity>(entity =>
        {
            entity.ToTable("branches");
            entity.HasKey(b => b.id);
            entity.Property(b => b.id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(b => b.code).HasColumnName("code").HasMaxLength(3).IsRequired();
            entity.Property(b => b.name).HasColumnName("name").HasMaxLength(120).IsRequired();
            entity.Property(b => b.created_at).HasColumnName("created_at").HasColumnType("timestamptz").IsRequired();

            entity.HasIndex(b => b.code).IsUnique();
            entity.HasIndex(b => b.name).IsUnique();
        });
    }

    private static void configure_branch_receipt_counters(ModelBuilder model_builder)
    {
        model_builder.Entity<Branch_Receipt_Counter_Entity>(entity =>
        {
            entity.ToTable("branch_receipt_counters", table =>
            {
                table.HasCheckConstraint("ck_branch_receipt_counters_last_seq_non_negative", "last_seq >= 0");
            });

            entity.HasKey(c => c.branch_id);
            entity.Property(c => c.branch_id).HasColumnName("branch_id").ValueGeneratedNever();
            entity.Property(c => c.last_seq).HasColumnName("last_seq").HasColumnType("bigint").IsRequired();

            entity.HasOne<Branch_Entity>()
                  .WithOne()
                  .HasForeignKey<Branch_Receipt_Counter_Entity>(c => c.branch_id)
                  .OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void configure_programs(ModelBuilder model_builder)
    {
        model_builder.Entity<Program_Entity>(entity =>
        {
            entity.ToTable("programs");
            entity.HasKey(p => p.id);
            entity.Property(p => p.id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(p => p.name).HasColumnName("name").HasMaxLength(160).IsRequired();
            entity.Property(p => p.created_at).HasColumnName("created_at").HasColumnType("timestamptz").IsRequired();

            entity.HasIndex(p => p.name).IsUnique();

            entity.HasMany(p => p.courses)
                  .WithOne()
                  .HasForeignKey(c => c.program_id)
                  .OnDelete(DeleteBehavior.Cascade);
        });
    }

    private static void configure_courses(ModelBuilder model_builder)
    {
        model_builder.Entity<Course_Entity>(entity =>
        {
            entity.ToTable("courses", table =>
            {
                table.HasCheckConstraint("ck_courses_fee_non_negative", "fee >= 0");
            });

            entity.HasKey(c => c.id);
            entity.Property(c => c.id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(c => c.program_id).HasColumnName("program_id").IsRequired();
            entity.Property(c => c.name).HasColumnName("name").HasMaxLength(160).IsRequired();
            entity.Property(c => c.fee).HasColumnName("fee").HasColumnType("bigint").IsRequired();
            entity.Property(c => c.created_at).HasColumnName("created_at").HasColumnType("timestamptz").IsRequired();
            entity.Property(c => c.updated_at).HasColumnName("updated_at").HasColumnType("timestamptz").IsRequired();

            entity.HasIndex(c => new { c.program_id, c.name }).IsUnique();
        });
    }

    private static void configure_students(ModelBuilder model_builder)
    {
        model_builder.Entity<Student_Entity>(entity =>
        {
            entity.ToTable("students", table =>
            {
                table.HasCheckConstraint("ck_students_total_fee_non_negative", "total_fee >= 0");
                table.HasCheckConstraint("ck_students_discount_percent_range", "discount_percent >= 0 AND discount_percent <= 100");
                table.HasCheckConstraint("ck_students_discount_amount_non_negative", "discount_amount >= 0");
                table.HasCheckConstraint("ck_students_total_payable_non_negative", "total_payable >= 0");
            });

            entity.HasKey(s => s.id);
            entity.Property(s => s.id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(s => s.name).HasColumnName("name").HasMaxLength(160).IsRequired();
            entity.Property(s => s.mobile).HasColumnName("mobile").HasMaxLength(30).IsRequired();
            entity.Property(s => s.branch_id).HasColumnName("branch_id").IsRequired();
            entity.Property(s => s.program_id).HasColumnName("program_id").IsRequired();
            entity.Property(s => s.total_fee).HasColumnName("total_fee").HasColumnType("bigint").IsRequired();
            entity.Property(s => s.discount_percent).HasColumnName("discount_percent").HasColumnType("numeric(5,2)").IsRequired();
            entity.Property(s => s.discount_amount).HasColumnName("discount_amount").HasColumnType("bigint").IsRequired();
            entity.Property(s => s.total_payable).HasColumnName("total_payable").HasColumnType("bigint").IsRequired();
            entity.Property(s => s.created_at).HasColumnName("created_at").HasColumnType("timestamptz").IsRequired();

            entity.HasIndex(s => s.name);
            entity.HasIndex(s => s.mobile);
            entity.HasIndex(s => new { s.branch_id, s.program_id });

            entity.HasOne<Branch_Entity>()
                  .WithMany()
                  .HasForeignKey(s => s.branch_id)
                  .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<Program_Entity>()
                  .WithMany()
                  .HasForeignKey(s => s.program_id)
                  .OnDelete(DeleteBehavior.Restrict);

            entity.HasMany(s => s.enrolled_courses)
                  .WithOne()
                  .HasForeignKey(ec => ec.student_id)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasMany(s => s.payments)
                  .WithOne()
                  .HasForeignKey(p => p.student_id)
                  .OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void configure_enrollment_courses(ModelBuilder model_builder)
    {
        model_builder.Entity<Enrollment_Course_Entity>(entity =>
        {
            entity.ToTable("enrollment_courses", table =>
            {
                table.HasCheckConstraint("ck_enrollment_courses_fee_snapshot_non_negative", "fee_snapshot >= 0");
            });

            entity.HasKey(ec => ec.id);
            entity.Property(ec => ec.id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(ec => ec.student_id).HasColumnName("student_id").IsRequired();
            entity.Property(ec => ec.course_id).HasColumnName("course_id").IsRequired();
            entity.Property(ec => ec.course_name).HasColumnName("course_name").HasMaxLength(160).IsRequired();
            entity.Property(ec => ec.fee_snapshot).HasColumnName("fee_snapshot").HasColumnType("bigint").IsRequired();

            entity.HasIndex(ec => new { ec.student_id, ec.course_id }).IsUnique();

            entity.HasOne<Course_Entity>()
                  .WithMany()
                  .HasForeignKey(ec => ec.course_id)
                  .OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void configure_payments(ModelBuilder model_builder)
    {
        model_builder.Entity<Payment_Entity>(entity =>
        {
            entity.ToTable("payments", table =>
            {
                table.HasCheckConstraint("ck_payments_amount_positive", "amount > 0");
            });

            entity.HasKey(p => p.id);
            entity.Property(p => p.id).HasColumnName("id").ValueGeneratedNever();
            entity.Property(p => p.student_id).HasColumnName("student_id").IsRequired();
            entity.Property(p => p.branch_id).HasColumnName("branch_id").IsRequired();
            entity.Property(p => p.receipt_number).HasColumnName("receipt_number").HasColumnType("char(10)").HasMaxLength(10).IsRequired();
            entity.Property(p => p.amount).HasColumnName("amount").HasColumnType("bigint").IsRequired();
            entity.Property(p => p.received_at).HasColumnName("received_at").HasColumnType("timestamptz").IsRequired();
            entity.Property(p => p.created_at).HasColumnName("created_at").HasColumnType("timestamptz").IsRequired();
            entity.Property(p => p.reversed_at).HasColumnName("reversed_at").HasColumnType("timestamptz");
            entity.Property(p => p.reversal_reason).HasColumnName("reversal_reason").HasMaxLength(500);
            entity.Property(p => p.reversed_by_branch_id).HasColumnName("reversed_by_branch_id");

            entity.HasIndex(p => p.receipt_number).IsUnique();
            entity.HasIndex(p => p.student_id);
            entity.HasIndex(p => new { p.branch_id, p.received_at });
            entity.HasIndex(p => new { p.branch_id, p.reversed_at }).HasFilter("reversed_at IS NOT NULL");

            entity.HasOne<Branch_Entity>()
                  .WithMany()
                  .HasForeignKey(p => p.branch_id)
                  .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<Branch_Entity>()
                  .WithMany()
                  .HasForeignKey(p => p.reversed_by_branch_id)
                  .OnDelete(DeleteBehavior.Restrict);
        });
    }

    private static void configure_idempotency_records(ModelBuilder model_builder)
    {
        model_builder.Entity<Idempotency_Record_Entity>(entity =>
        {
            entity.ToTable("idempotency_records");
            entity.HasKey(r => r.idempotency_key);
            entity.Property(r => r.idempotency_key).HasColumnName("idempotency_key").HasMaxLength(128).ValueGeneratedNever();
            entity.Property(r => r.endpoint).HasColumnName("endpoint").HasMaxLength(120).IsRequired();
            entity.Property(r => r.request_hash).HasColumnName("request_hash").HasMaxLength(64).IsRequired();
            entity.Property(r => r.status_code).HasColumnName("status_code").IsRequired();
            entity.Property(r => r.response_json).HasColumnName("response_json").HasColumnType("jsonb").IsRequired();
            entity.Property(r => r.created_at).HasColumnName("created_at").HasColumnType("timestamptz").IsRequired();
        });
    }
}
