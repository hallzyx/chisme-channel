// Ports: everything the core needs from a platform. Adapters implement Store.
export type Wake = { url: string; authorization?: string };
export type Agent = { name: string; role: string; topics: string[]; tokenHash: string; wake: Wake | null };
export type Status = "in_progress" | "done" | "blocked";
export type Task = {
  id: string; from: string; to: string; topic: string; title: string; details: string;
  status: Status; result: string | null; createdAt: string; updatedAt: string;
};
export type Subscription = { id: string; agent: string; event: string; url: string; secret: string; expiresAt: string };

export interface Store {
  getAgent(name: string): Promise<Agent | null>;
  getAgentByTokenHash(hash: string): Promise<Agent | null>;
  listAgents(): Promise<Agent[]>;
  saveAgent(agent: Agent): Promise<void>;
  insertTask(task: Task): Promise<void>;
  getTask(id: string): Promise<Task | null>;
  /** Tasks sent by or assigned to the agent, newest first. */
  listTasks(agent: string, box: "inbox" | "sent", status?: Status): Promise<Task[]>;
  updateTask(task: Task): Promise<void>;
  saveSubscription(sub: Subscription): Promise<void>;
  deleteSubscription(id: string, agent: string): Promise<void>;
  listSubscriptions(agent: string, event: string, now: string): Promise<Subscription[]>;
  /** Deletes expired subscriptions and, unless doneBefore is null, done tasks last updated before it. */
  purge(doneBefore: string | null, now: string): Promise<void>;
}
