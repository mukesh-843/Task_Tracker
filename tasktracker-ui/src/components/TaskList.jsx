import { useState } from 'react';

export default function TaskList({ tasks, onToggle, onDelete, onEdit, onReorder, enableDrag = false }) {
  const [draggingId, setDraggingId] = useState(null);
  const [overId, setOverId] = useState(null);

  const handleDragStart = (e, id) => {
    if (!enableDrag) return;
    setDraggingId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(id));
  };

  const handleDragOver = (e, id) => {
    if (!enableDrag) return;
    e.preventDefault();
    if (id !== draggingId) setOverId(id);
  };

  const handleDrop = (e, id) => {
    if (!enableDrag) return;
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== String(id)) {
      onReorder?.(sourceId, id);
    }
    setDraggingId(null);
    setOverId(null);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setOverId(null);
  };
  if (!tasks.length) {
    return (
      <div className="panel">
        <header className="panel-header">
          <h3>No tasks yet</h3>
          <p>Add a task to get rolling.</p>
        </header>
      </div>
    );
  }

  const getDueLabel = (dueDate) => {
    if (!dueDate) return null;
    const d = new Date(dueDate);
    if (Number.isNaN(d)) return null;
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const diffDays = Math.floor((d - start) / 86400000);
    if (diffDays === 0) return 'Due today';
    if (diffDays === 1) return 'Due tomorrow';
    if (diffDays < 0) return 'Overdue';
    return `Due in ${diffDays}d`;
  };

  return (
    <div className="task-list">
      {tasks.map((task) => {
        const dueLabel = getDueLabel(task.dueDate);
        const dragging = draggingId === task.id;
        const over = overId === task.id;
        return (
          <article
            key={task.id}
            className={`task ${task.isCompleted ? 'done' : ''} ${dragging ? 'dragging' : ''} ${over ? 'drop-target' : ''}`.trim()}
            draggable={enableDrag}
            onDragStart={(e) => handleDragStart(e, task.id)}
            onDragOver={(e) => handleDragOver(e, task.id)}
            onDrop={(e) => handleDrop(e, task.id)}
            onDragEnd={handleDragEnd}
          >
            <div>
              <div className="task-title">{task.title}</div>
              <div className="task-meta">
                <span className="pill ghost status-pill">{task.isCompleted ? 'Done' : 'Open'}</span>
                {task.priority && <span className={`pill ${task.priority}`}>{task.priority}</span>}
                {task.category && <span className="pill ghost">{task.category}</span>}
                {dueLabel && <span className="pill ghost">{dueLabel}</span>}
                {task.recurrencePattern && task.recurrencePattern !== 'none' && (
                  <span className="pill ghost">{task.recurrencePattern}</span>
                )}
              </div>
            </div>
            <div className="task-actions">
              <button className="ghost" onClick={() => onToggle(task.id)}>
                {task.isCompleted ? 'Mark active' : 'Complete'}
              </button>
              <button className="ghost" onClick={() => onEdit?.(task)}>Edit</button>
              <button className="ghost danger" onClick={() => onDelete(task.id)}>Delete</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
