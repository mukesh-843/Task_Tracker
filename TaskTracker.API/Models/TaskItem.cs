namespace TaskTracker.API.Models;
public class TaskItem
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public bool IsCompleted { get; set; }
    public string? Priority { get; set; } // "high", "medium", "low"
    public string? Category { get; set; }
    public DateTime? DueDate { get; set; }
    public DateTime? CompletedAt { get; set; }
    public string? Notes { get; set; }
    public string? RecurrencePattern { get; set; } // "daily", "weekly", "monthly", "none"
    public DateTime? NextRecurrence { get; set; }
    public int UserId { get; set; }
    public DateTime CreatedAt { get; set; }
}