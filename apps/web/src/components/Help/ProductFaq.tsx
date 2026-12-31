import { Accordion, AccordionItem } from '../ui/Accordion';
import React from 'react';
import { HOME_FAQ } from '../../homeFaqConfig';
import {
  SITE_DEFINITION,
  SITE_LICENSE,
  SITE_NAME,
  SITE_REPOSITORY_URL,
} from '../../seoConfig';

/** 产品实体定义：简洁客观的一句话说明产品是什么。 */
export const ProductIntroCard: React.FC = () => (
  <header
    aria-labelledby="product-intro-title"
    className="rounded-lg border border-divider bg-score-paper px-4 py-4 sm:px-5"
  >
    <h1 id="product-intro-title" className="text-base font-semibold text-ink sm:text-lg">
      {SITE_NAME}（hh-jianpu）
    </h1>
    <p className="mt-1.5 text-sm leading-6 text-secondary">{SITE_DEFINITION}</p>
    <p className="mt-2 text-xs leading-5 text-secondary">
      开源仓库：
      <a
        href={SITE_REPOSITORY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-link underline-offset-2 hover:underline"
      >
        github.com/jachy-h/hh-jianpu
      </a>
      <span aria-hidden="true"> · </span>
      许可：{SITE_LICENSE}
    </p>
  </header>
);

interface ProductFaqListProps {
  readonly collapsible?: boolean;
}

export const ProductFaqList: React.FC<ProductFaqListProps> = ({ collapsible = false }) => collapsible ? (
  <Accordion type="multiple" className="divide-y divide-divider">
    {HOME_FAQ.map(({ question, answer }) => (
      <AccordionItem key={question} value={question} title={question} triggerClassName="py-3 text-sm font-medium">
        <p className="break-words pb-3 text-sm leading-6 text-secondary">{answer}</p>
      </AccordionItem>
    ))}
  </Accordion>
) : (
  <div className="divide-y divide-divider">
    {HOME_FAQ.map(item => (
      <article key={item.question} className="py-3 first:pt-0 last:pb-0">
        <h3 className="text-sm font-medium text-ink">{item.question}</h3>
        <p className="mt-1 break-words text-sm leading-6 text-secondary">{item.answer}</p>
      </article>
    ))}
  </div>
);

/** 带标题的常见问题区块，供帮助页静态壳使用。 */
export const ProductFaqSection: React.FC = () => (
  <section
    aria-labelledby="product-faq-heading"
    className="rounded-lg border border-divider bg-score-paper px-4 py-4 sm:px-5"
  >
    <h2 id="product-faq-heading" className="text-base font-semibold text-ink">常见问题</h2>
    <div className="mt-1">
      <ProductFaqList />
    </div>
  </section>
);
