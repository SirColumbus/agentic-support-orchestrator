import type { ReactNode } from 'react';

interface AuthCardProperties {
  readonly children: ReactNode;
  readonly description: string;
  readonly eyebrow?: string;
  readonly title: string;
}

export const AuthCard = ({
  children,
  description,
  eyebrow = 'Northstar Support',
  title,
}: AuthCardProperties) => (
  <main className="auth-page">
    <div className="auth-wordmark-shell">
      <a className="auth-wordmark" href="/" aria-label="Northstar help center">
        <span aria-hidden="true">✦</span>
        <strong>Northstar</strong>
      </a>
    </div>
    <div className="auth-stage">
      <header className="auth-introduction">
        <p className="sr-only">{eyebrow}</p>
        <h1 id="auth-title">{title}</h1>
        <p className="auth-description">{description}</p>
      </header>
      <section className="auth-card" aria-labelledby="auth-title">
        {children}
      </section>
    </div>
  </main>
);
