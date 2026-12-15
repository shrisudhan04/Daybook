export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="page-header">
      <div className="page-header__text">
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      <div className="page-header__actions">{actions}</div>
    </header>
  );
}
