import type { Agent, Attachment, Status, Store, Subscription, Task } from "../../core/ports.ts";

const agent = (r: any): Agent | null =>
  r && { name: r.name, role: r.role, topics: JSON.parse(r.topics), tokenHash: r.token_hash, wake: r.wake ? JSON.parse(r.wake) : null };
const task = (r: any): Task => ({
  id: r.id, from: r.sender, to: r.assignee, topic: r.topic, title: r.title, details: r.details,
  status: r.status, result: r.result, createdAt: r.created_at, updatedAt: r.updated_at,
});

const attachment = (r: any): Attachment =>
  ({ id: r.id, taskId: r.task_id, owner: r.owner, name: r.name, type: r.type, size: r.size, createdAt: r.created_at });

export class D1Store implements Store {
  private db: D1Database;
  constructor(db: D1Database) { this.db = db; }
  private q(sql: string, ...args: unknown[]) { return this.db.prepare(sql).bind(...args); }

  async getAgent(name: string) { return agent(await this.q("SELECT * FROM agents WHERE name = ?", name).first()); }
  async getAgentByTokenHash(h: string) { return agent(await this.q("SELECT * FROM agents WHERE token_hash = ?", h).first()); }
  async listAgents() { return (await this.q("SELECT * FROM agents ORDER BY name").all()).results.map((r) => agent(r)!); }
  async saveAgent(a: Agent) {
    await this.q("INSERT INTO agents VALUES (?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET role=excluded.role, topics=excluded.topics, token_hash=excluded.token_hash, wake=excluded.wake",
      a.name, a.role, JSON.stringify(a.topics), a.tokenHash, a.wake ? JSON.stringify(a.wake) : null).run();
  }
  async insertTask(t: Task) {
    await this.q("INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?,?)",
      t.id, t.from, t.to, t.topic, t.title, t.details, t.status, t.result, t.createdAt, t.updatedAt).run();
  }
  async getTask(id: string) { const r = await this.q("SELECT * FROM tasks WHERE id = ?", id).first(); return r ? task(r) : null; }
  async listTasks(name: string, box: "inbox" | "sent", status?: Status) {
    const column = box === "inbox" ? "assignee" : "sender";
    const stmt = status
      ? this.q(`SELECT * FROM tasks WHERE ${column} = ? AND status = ? ORDER BY created_at DESC LIMIT 50`, name, status)
      : this.q(`SELECT * FROM tasks WHERE ${column} = ? ORDER BY created_at DESC LIMIT 50`, name);
    return (await stmt.all()).results.map(task);
  }
  async updateTask(t: Task) {
    await this.q("UPDATE tasks SET status = ?, result = ?, updated_at = ? WHERE id = ?", t.status, t.result, t.updatedAt, t.id).run();
  }
  async saveAttachment(f: Attachment) {
    await this.q("INSERT INTO attachments VALUES (?,?,?,?,?,?,?)", f.id, f.taskId, f.owner, f.name, f.type, f.size, f.createdAt).run();
  }
  async getAttachment(id: string) { const r = await this.q("SELECT * FROM attachments WHERE id = ?", id).first(); return r ? attachment(r) : null; }
  async listAttachments(taskId: string) { return (await this.q("SELECT * FROM attachments WHERE task_id = ? ORDER BY created_at", taskId).all()).results.map(attachment); }
  async setAttachmentTask(id: string, taskId: string) { await this.q("UPDATE attachments SET task_id = ? WHERE id = ? AND task_id IS NULL", taskId, id).run(); }
  async listExpiredAttachments(doneBefore: string | null, orphanBefore: string) {
    // A null doneBefore matches no task, so only orphans expire. 500 per run is within R2 and D1 limits.
    const { results } = await this.q(
      "SELECT id FROM attachments WHERE (task_id IS NULL AND created_at < ?) OR task_id IN (SELECT id FROM tasks WHERE status = 'done' AND updated_at < ?) LIMIT 500",
      orphanBefore, doneBefore).all<{ id: string }>();
    return results.map((r) => r.id);
  }
  async deleteAttachments(ids: string[]) {
    // D1 allows 100 bound parameters per query.
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100);
      await this.q(`DELETE FROM attachments WHERE id IN (${part.map(() => "?").join(",")})`, ...part).run();
    }
  }
  async saveUploadLink(hash: string, name: string, expiresAt: string) { await this.q("INSERT INTO upload_links VALUES (?,?,?)", hash, name, expiresAt).run(); }
  async getUploadLinkAgent(hash: string, now: string) {
    return (await this.q("SELECT agent FROM upload_links WHERE hash = ? AND expires_at > ?", hash, now).first<{ agent: string }>())?.agent ?? null;
  }
  async saveSubscription(s: Subscription) {
    await this.q("INSERT INTO subscriptions VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET secret=excluded.secret, expires_at=excluded.expires_at",
      s.id, s.agent, s.event, s.url, s.secret, s.expiresAt).run();
  }
  async deleteSubscription(id: string, name: string) { await this.q("DELETE FROM subscriptions WHERE id = ? AND agent = ?", id, name).run(); }
  async purge(doneBefore: string | null, now: string) {
    await this.q("DELETE FROM subscriptions WHERE expires_at <= ?", now).run();
    await this.q("DELETE FROM upload_links WHERE expires_at <= ?", now).run();
    if (doneBefore) await this.q("DELETE FROM tasks WHERE status = 'done' AND updated_at < ? AND id NOT IN (SELECT task_id FROM attachments WHERE task_id IS NOT NULL)", doneBefore).run();
  }
  async listSubscriptions(name: string, event: string, now: string) {
    const { results } = await this.q("SELECT * FROM subscriptions WHERE agent = ? AND event = ? AND expires_at > ?", name, event, now).all<any>();
    return results.map((r) => ({ id: r.id, agent: r.agent, event: r.event, url: r.url, secret: r.secret, expiresAt: r.expires_at }));
  }
}
