// Tasks running in other tabs, so the user can see them from anywhere and
// go to one: its tab comes to the front with its panel open.
import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { openPanelOn } from '../../browser/side-panel.ts';
import { listRunningTasks, watchRunningTasks, type RunningTask } from '../../storage/running.ts';

function show(task: RunningTask) {
  // Opening the panel needs the click's user gesture: call it first.
  openPanelOn(task.tabId).catch(() => undefined);
  void browser.tabs
    .update(task.tabId, { active: true })
    .then((tab) => tab && browser.windows.update(tab.windowId, { focused: true }))
    .catch(() => undefined);
}

/** `sessionKey`: this panel's session, whose own tasks the chat already shows. */
export function RunningTasks({ sessionKey }: { sessionKey: string }) {
  const [tasks, setTasks] = useState<RunningTask[]>([]);
  useEffect(() => {
    void listRunningTasks().then(setTasks);
    return watchRunningTasks(setTasks);
  }, []);
  const others = tasks.filter((t) => t.sessionKey !== sessionKey);
  if (others.length === 0) return null;
  return (
    <section className="running-tasks" aria-label="Other tasks">
      <ul>
        {others.map((task) => (
          <li key={task.id} className={task.status}>
            <span className="task-dot" aria-hidden="true" />
            <span className="task-title">{task.title}</span>
            <span className="task-status">
              {task.status === 'needs-you' ? 'needs you' : 'working'}
            </span>
            <button
              type="button"
              className="chip"
              aria-label={`Show ${task.title}`}
              onClick={() => {
                show(task);
              }}
            >
              Show
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
