import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../ui/shadcn';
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
      <Button asChild variant="ghost" size="sm" className="lab-page-back">
        {home ? (
          <a href="/">
            <ArrowLeft size={15} aria-hidden />
            返回首页
          </a>
        ) : (
          <Link to="/labs">
            <ArrowLeft size={15} aria-hidden />
            返回实验室
          </Link>
        )}
      </Button>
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
