// Task and permission rules. No platform code here.
import { HubError } from "./errors.ts";
import type { Agent, Status, Store, Task } from "./ports.ts";

const MAX_TEXT = 20_000;
export const STATUSES: Status[] = ["in_progress", "done", "blocked"];

export function text(value: unknown, field: string, max = MAX_TEXT): string {
  if (typeof value !== "string" || !value.trim()) throw new HubError(`'${field}' is required`);
  if (value.length > max) throw new HubError(`'${field}' is longer than ${max} characters`);
  return value;
}

/** Agents only see peers that share at least one topic with them. */
export async function peers(store: Store, me: Agent) {
  return (await store.listAgents())
    .filter((a) => a.name !== me.name)
    .map((a) => ({ name: a.name, role: a.role, sharedTopics: a.topics.filter((t) => me.topics.includes(t)) }))
    .filter((a) => a.sharedTopics.length > 0);
}

export async function addTask(store: Store, me: Agent, args: Record<string, unknown>): Promise<Task> {
  const to = text(args.to, "to", 64);
  const topic = text(args.topic, "topic", 64);
  const other = await store.getAgent(to);
  // Same message for "unknown" and "not allowed", so names cannot be probed.
  if (to === me.name || !other || !me.topics.includes(topic) || !other.topics.includes(topic)) {
    throw new HubError(`You cannot send '${topic}' tasks to '${to}'`);
  }
  const now = new Date().toISOString();
  const task: Task = {
    id: crypto.randomUUID(), from: me.name, to, topic,
    title: text(args.title, "title", 200), details: text(args.details, "details"),
    status: "in_progress", result: null, createdAt: now, updatedAt: now,
  };
  await store.insertTask(task);
  return task;
}

/** A task is visible to its sender and assignee while they still hold its topic. */
export async function getTask(store: Store, me: Agent, id: unknown): Promise<Task> {
  const task = await store.getTask(text(id, "id", 64));
  if (!task || (task.from !== me.name && task.to !== me.name) || !me.topics.includes(task.topic)) {
    throw new HubError("Task not found");
  }
  return task;
}

export async function listTasks(store: Store, me: Agent, args: Record<string, unknown>) {
  const box = args.box === "sent" ? "sent" : "inbox";
  const status = STATUSES.find((s) => s === args.status);
  return (await store.listTasks(me.name, box, status)).filter((t) => me.topics.includes(t.topic));
}

export async function updateTask(store: Store, me: Agent, args: Record<string, unknown>): Promise<Task> {
  const task = await getTask(store, me, args.id);
  if (task.to !== me.name) throw new HubError("Only the assignee can update a task");
  const status = STATUSES.find((s) => s === args.status);
  if (!status) throw new HubError(`'status' must be one of ${STATUSES.join(", ")}`);
  const next = { ...task, status, result: text(args.result, "result"), updatedAt: new Date().toISOString() };
  await store.updateTask(next);
  return next;
}
