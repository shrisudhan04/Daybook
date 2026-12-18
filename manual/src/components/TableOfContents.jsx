import { useEffect, useState } from 'react';

/** "On this page": the headings of the article, with the one being read highlighted. */
export function TableOfContents({ items }) {
  const [active, setActive] = useState(items[0]?.id);
  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter(Boolean);
    if (!els.length) return undefined;
    const seen = new Map();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => seen.set(e.target.id, e.isIntersecting));
        const first = els.find((el) => seen.get(el.id));
        if (first) setActive(first.id);
      },
      { rootMargin: '-80px 0px -60% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items]);
  if (items.length < 2) return <aside className="toc" aria-hidden="true" />;
  return (
    <nav className="toc no-print" aria-label="On this page">
      <p>On this page</p>
      <ul>
        {items.map((i) => (
          <li key={i.id} className={i.sub ? 'toc__sub' : undefined}>
            <a href={`#${i.id}`} className={active === i.id ? 'active' : undefined}>
              {i.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
