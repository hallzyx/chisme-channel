// Ports: everything the core needs from a platform. Adapters implement Store.
export type Wake = { url: string; authorization?: string };
export type Agent = { name: string; role: string; topics: string[]; tokenHash: string; wake: Wake | null };
export type Status = "in_progress" | "done" | "blocked";
export type Task = {
  id: string; from: string; to: string; topic: string; title: string; details: string;
  status: Status; result: string | null; createdAt: string; updatedAt: string;
};
export type Attachment = { id: string; taskId: string | null; owner: string; name: string; type: string; size: number; createdAt: string };
/** Where image bytes live. Optional: without it chismebot is text only. */
export interface Files {
  put(key: string, bytes: Uint8Array<ArrayBuffer>, type: string): Promise<void>;
  get(key: string): Promise<Uint8Array<ArrayBuffer> | null>;
  delete(keys: string[]): Promise<void>;
}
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
  saveAttachment(file: Attachment): Promise<void>;
  getAttachment(id: string): Promise<Attachment | null>;
  listAttachments(taskId: string): Promise<Attachment[]>;
  setAttachmentTask(id: string, taskId: string): Promise<void>;
  /** Files whose task is about to be purged, plus uploads never attached to a task. */
  listExpiredAttachments(doneBefore: string | null, orphanBefore: string): Promise<string[]>;
  deleteAttachments(ids: string[]): Promise<void>;
  /** Short-lived upload permission for one agent; only the hash of the key is stored. */
  saveUploadLink(hash: string, agent: string, expiresAt: string): Promise<void>;
  getUploadLinkAgent(hash: string, now: string): Promise<string | null>;
  saveSubscription(sub: Subscription): Promise<void>;
  deleteSubscription(id: string, agent: string): Promise<void>;
  listSubscriptions(agent: string, event: string, now: string): Promise<Subscription[]>;
  /** Deletes expired subscriptions and upload links and, unless doneBefore is null, done tasks last updated before it. */
  purge(doneBefore: string | null, now: string): Promise<void>;
}
