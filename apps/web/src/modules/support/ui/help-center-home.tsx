'use client';

import { useMemo, useState } from 'react';

const collections = [
  [
    'Account security',
    'Protect your Northstar account and report concerns',
    'lock',
    'account-security',
  ],
  [
    'Charges and billing',
    'Charge descriptions, payment timing and billing questions',
    'card',
    'charges-billing',
  ],
  ['Orders and delivery', 'Tracking, late deliveries and order concerns', 'box', 'orders-delivery'],
  [
    'Returns and refunds',
    'Information needed for a manual support review',
    'return',
    'returns-refunds',
  ],
] as const;

const CollectionIcon = ({ name }: { readonly name: string }) => (
  <svg aria-hidden="true" viewBox="0 0 28 28">
    {name === 'account' || name === 'card' ? (
      <>
        <rect x="3.5" y="6.5" width="21" height="14" rx="2" />
        <path d="M3.5 11h21M8 17h5" />
      </>
    ) : name === 'lock' || name === 'shield' ? (
      <>
        <path d="M14 3.5 23 7v6.5c0 5.2-3.8 9.3-9 11-5.2-1.7-9-5.8-9-11V7l9-3.5Z" />
        <path d="m10.5 14 2.2 2.2 4.8-5" />
      </>
    ) : name === 'person' ? (
      <>
        <circle cx="14" cy="9" r="4" />
        <path d="M6 24c.8-5 3.5-7.5 8-7.5S21.2 19 22 24" />
      </>
    ) : name === 'chat' ? (
      <path d="M4 5.5h20v13H11l-6.5 4v-4H4v-13Z" />
    ) : name === 'document' ? (
      <>
        <path d="M7 3.5h10l5 5V24H7V3.5Z" />
        <path d="M17 3.5v5h5M10.5 14h8M10.5 18h8" />
      </>
    ) : name === 'bug' || name === 'spark' ? (
      <>
        <path d="M14 3v5M6.2 6.2l3.6 3.6M3 14h5M6.2 21.8l3.6-3.6M14 25v-5M21.8 21.8l-3.6-3.6M25 14h-5M21.8 6.2l-3.6 3.6" />
        <circle cx="14" cy="14" r="4" />
      </>
    ) : (
      <path d="M3.5 8.5h8l2.2 2.7h10.8v10.3a3 3 0 0 1-3 3h-15a3 3 0 0 1-3-3v-13Zm0 3h21" />
    )}
  </svg>
);

export const HelpCenterHome = () => {
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return normalized.length === 0
      ? collections
      : collections.filter(([title, description]) =>
          `${title} ${description}`.toLocaleLowerCase().includes(normalized),
        );
  }, [query]);

  return (
    <>
      <h1 className="sr-only">Northstar Support Help Center</h1>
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
      <section className="collection-grid" aria-label="Support collections" aria-live="polite">
        {matches.length === 0 ? (
          <div className="help-no-results">
            <strong>No matching collections</strong>
            <span>Try a broader search, or use the support button to create a case.</span>
          </div>
        ) : (
          matches.map(([title, description, icon, articleId]) => (
            <a
              className="collection-card"
              href={`/collections/northstar-support#${articleId}`}
              key={title}
            >
              <span className="collection-icon">
                <CollectionIcon name={icon} />
              </span>
              <span className="collection-copy">
                <h2>{title}</h2>
                <p>{description}</p>
              </span>
            </a>
          ))
        )}
      </section>
    </>
  );
};
