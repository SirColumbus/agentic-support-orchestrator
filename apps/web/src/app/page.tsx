export default function HomePage() {
  return (
    <main>
      <div className="shell">
        <section className="identity" aria-labelledby="project-title">
          <div className="introduction">
            <p className="eyebrow">Northstar engineering foundation</p>
            <h1 id="project-title">Agentic Support Orchestrator</h1>
            <p className="summary">
              A multi-tenant support-operations platform built around deterministic policy,
              controlled action, human oversight, and complete auditability.
            </p>
          </div>

          <aside className="status-panel" aria-label="Current project phase">
            <div>
              <p className="status-label">Current phase</p>
              <p className="phase">Phase 1 foundation</p>
            </div>
            <ul className="foundation-list">
              <li>Independent web and worker services</li>
              <li>Validated configuration and safe logging</li>
              <li>Versioned database and container foundations</li>
            </ul>
          </aside>
        </section>
      </div>
    </main>
  );
}
