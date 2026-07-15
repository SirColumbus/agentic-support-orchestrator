'use client';

import { useMemo, useState } from 'react';

const articles = [
  {
    description:
      'Use a unique password, keep recovery email access current, and contact support if you see activity you do not recognize. Support will never ask for your password or one-time code.',
    id: 'account-security',
    title: 'Keep your Northstar account secure',
  },
  {
    description:
      'Check the transaction date, amount, merchant description, and order reference before opening a case. Include those non-sensitive details so support can investigate without collecting full payment-card data.',
    id: 'charges-billing',
    title: 'Charges and billing',
  },
  {
    description:
      'Review the latest tracking event and delivery address first. If tracking has stopped or the order is late, provide the order reference and the last carrier update in your case.',
    id: 'orders-delivery',
    title: 'Order and delivery help',
  },
  {
    description:
      'Provide the order reference, affected item, issue, and preferred outcome. A support agent will review the request manually; submitting a case does not approve or issue a refund.',
    id: 'returns-refunds',
    title: 'Returns and refund requests',
  },
] as const;

const Chevron = () => (
  <svg aria-hidden="true" className="article-chevron" viewBox="0 0 20 20">
    <path d="m7 4 6 6-6 6" />
  </svg>
);

export const HelpCenterCollection = () => {
  const [query, setQuery] = useState('');
  const filteredArticles = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return normalizedQuery.length === 0
      ? articles
      : articles.filter((article) =>
          `${article.title} ${article.description}`.toLocaleLowerCase().includes(normalizedQuery),
        );
  }, [query]);

  return (
    <>
      <label className="help-search">
        <span className="sr-only">Search for support articles</span>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
        <input
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          placeholder="Search for articles..."
          type="search"
          value={query}
        />
      </label>

      <section className="help-collection" aria-labelledby="collection-title">
        <p className="help-breadcrumb">
          <span>All collections</span>
          <Chevron />
          <span>Northstar Support</span>
        </p>
        <div className="help-collection-heading">
          <div className="folder-tile" aria-hidden="true">
            <svg viewBox="0 0 28 28">
              <path d="M3.5 8.5h8l2.2 2.7h10.8v10.3a3 3 0 0 1-3 3h-15a3 3 0 0 1-3-3v-13Zm0 3h21" />
            </svg>
          </div>
          <div>
            <h1 id="collection-title">Northstar Support</h1>
            <p>
              Guidance for your account, orders, billing, deliveries, returns, and support cases.
            </p>
          </div>
        </div>

        <div className="help-article-list" aria-live="polite">
          {filteredArticles.length === 0 ? (
            <div className="help-no-results">
              <strong>No matching articles</strong>
              <span>Try a broader search, or use the support button to create a case.</span>
            </div>
          ) : (
            filteredArticles.map((article) => (
              <article className="help-article-row" id={article.id} key={article.title}>
                <span>
                  <strong>{article.title}</strong>
                  <small>{article.description}</small>
                </span>
              </article>
            ))
          )}
        </div>
      </section>
    </>
  );
};
