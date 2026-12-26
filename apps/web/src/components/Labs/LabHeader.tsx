import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import './LabHeader.css';

interface LabHeaderProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly home?: boolean;
}

export function LabHeader({ title, description, actions, home = false }: LabHeaderProps) {
  return (
    <header className="lab-page-heading">
      <nav aria-label="面包屑" className="lab-breadcrumb">
        <ol>
          <li><a href="/">首页</a></li>
          {!home && <li><Link to="/labs">实验室</Link></li>}
          <li aria-current="page">{title}</li>
        </ol>
      </nav>
      <div className="lab-page-heading-row">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="lab-page-heading-actions">{actions}</div>}
      </div>
    </header>
  );
}
