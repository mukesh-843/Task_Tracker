import { useEffect, useState } from 'react';

const defaultTask = {
  title: '',
  category: '',
  priority: 'medium',
  dueDate: '',
  notes: '',
  recurrencePattern: 'none'
};

export default function TaskForm({ onSubmit, loading, initialTask, mode = 'create', onCancel }) {
  const [task, setTask] = useState(() => initialTask ? normalizeTask(initialTask) : defaultTask);

  useEffect(() => {
    setTask(initialTask ? normalizeTask(initialTask) : defaultTask);
  }, [initialTask]);

  const handleChange = (field, value) => {
    setTask((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(task);
    if (mode === 'create') setTask(defaultTask);
  };

  return (
    <form className="panel" onSubmit={handleSubmit}>
      <header className="panel-header">
        <h3>{mode === 'edit' ? 'Edit task' : 'Create task'}</h3>
        <p>{mode === 'edit' ? 'Adjust details and resave.' : 'Capture what needs to happen next.'}</p>
      </header>
      <label className="field">
        <span>Title</span>
        <input
          type="text"
          value={task.title}
          onChange={(e) => handleChange('title', e.target.value)}
          placeholder="Plan the next sprint"
          required
        />
      </label>
      <div className="grid two">
        <label className="field">
          <span>Category</span>
          <input
            type="text"
            value={task.category}
            onChange={(e) => handleChange('category', e.target.value)}
            placeholder="Work, Personal"
          />
        </label>
        <label className="field">
          <span>Priority</span>
          <select
            value={task.priority}
            onChange={(e) => handleChange('priority', e.target.value)}
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
      </div>
      <div className="grid two">
        <label className="field">
          <span>Due date</span>
          <input
            type="date"
            value={task.dueDate}
            onChange={(e) => handleChange('dueDate', e.target.value)}
          />
        </label>
        <label className="field">
          <span>Recurs</span>
          <select
            value={task.recurrencePattern}
            onChange={(e) => handleChange('recurrencePattern', e.target.value)}
          >
            <option value="none">None</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
      </div>
      <label className="field">
        <span>Notes</span>
        <textarea
          value={task.notes}
          onChange={(e) => handleChange('notes', e.target.value)}
          placeholder="Context, links, or checklists"
          rows={3}
        />
      </label>
      <button className="primary" type="submit" disabled={loading}>
        {loading ? (mode === 'edit' ? 'Saving…' : 'Adding…') : (mode === 'edit' ? 'Save task' : 'Add task')}
      </button>
      {mode === 'edit' && (
        <button className="ghost" type="button" onClick={onCancel} style={{ marginTop: '8px' }}>
          Cancel
        </button>
      )}
    </form>
  );
}

function normalizeTask(task) {
  const normalized = { ...defaultTask, ...task };
  if (task.dueDate) {
    const d = new Date(task.dueDate);
    if (!Number.isNaN(d)) normalized.dueDate = d.toISOString().slice(0, 10);
  }
  return normalized;
}
