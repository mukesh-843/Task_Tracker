namespace TaskTracker.API.DTOs;

public class CreateTaskDto
{
    public string Title { get; set; } = string.Empty;
    public string? Category { get; set; }
    public string? Priority { get; set; } // "high", "medium", "low"
    public DateTime? DueDate { get; set; }
    public string? Notes { get; set; }
    public string? RecurrencePattern { get; set; } // "daily", "weekly", "monthly", "none"
}
