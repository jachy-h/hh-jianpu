import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CommunityTagList from '../components/CommunityScores/CommunityTagList';
import CommunityTagFilter from '../components/CommunityScores/CommunityTagFilter';
import Tag from '../components/ui/Tag';
import TagInput from '../components/ui/TagInput';
import TagCombobox from '../components/ui/TagCombobox';
import { isTagCommitKey, mergeTagDraft } from '../components/ui/tagInputUtils';
import {
  COMMUNITY_TAG_LIMIT, COMMUNITY_TAG_SUGGESTIONS,
  communityText as copy, formatAddTagLabel, formatRemoveTagLabel,
} from '../communityScoresConfig';

describe('统一标签输入组件', () => {
  it('统一标签组件支持展示、移除与添加按钮', () => {
    const display = renderToStaticMarkup(<Tag tag="流行" />);
    expect(display).toContain('rounded-sm');
    expect(display).toContain('bg-transparent');
    expect(display).toContain('border-divider');
    expect(display).toContain('text-[11px]');
    expect(display).toContain('font-normal');
    expect(display).toContain('aria-hidden="true">#</span>');
    expect(display).toContain('>流行<');
    expect(display).not.toContain('bg-ink');
    expect(display).not.toContain('bg-canvas');
    expect(display).not.toContain('font-mono');

    const removable = renderToStaticMarkup(
      <Tag tag="流行" onRemove={() => undefined} removeLabel={formatRemoveTagLabel('流行')} />,
    );
    expect(removable).toContain(`aria-label="${formatRemoveTagLabel('流行')}"`);

    const add = renderToStaticMarkup(
      <Tag tag="洞箫" tone="add" onClick={() => undefined} ariaLabel={formatAddTagLabel('洞箫')} />,
    );
    expect(add).toContain('data-tag-suggestion=""');
    expect(add).toContain(`aria-label="${formatAddTagLabel('洞箫')}"`);
    expect(add).toContain('aria-hidden="true">+</span>');
    expect(add).toContain('border-dashed');
    expect(add).toContain('bg-transparent');
    expect(add).not.toContain('font-mono');
  });

  it('标签上限为 5 个并提供乐器与风格推荐', () => {
    expect(COMMUNITY_TAG_LIMIT).toBe(5);
    expect(COMMUNITY_TAG_SUGGESTIONS).toContain('洞箫');
    expect(COMMUNITY_TAG_SUGGESTIONS).toContain('古风');
  });

  it('回车、空格与中英文逗号都会确认标签', () => {
    expect(isTagCommitKey('Enter')).toBe(true);
    expect(isTagCommitKey(' ')).toBe(true);
    expect(isTagCommitKey(',')).toBe(true);
    expect(isTagCommitKey('，')).toBe(true);
    expect(isTagCommitKey('a')).toBe(false);
  });

  it('把草稿按逗号、中文逗号或空白拆分去重并保留已有顺序', () => {
    expect(mergeTagDraft([], '流行 古风，原创,流行', 5, 20)).toEqual({
      ok: true,
      tags: ['流行', '古风', '原创'],
    });
    expect(mergeTagDraft(['流行'], ' 流行 ', 5, 20)).toEqual({ ok: true, tags: ['流行'] });
    expect(mergeTagDraft(['流行'], '   ', 5, 20)).toEqual({ ok: true, tags: ['流行'] });
  });

  it('拒绝超长、超量与控制字符标签', () => {
    expect(mergeTagDraft([], '谱'.repeat(21), 5, 20)).toEqual({ ok: false });
    expect(mergeTagDraft(['一', '二', '三', '四', '五'], '六', 5, 20)).toEqual({ ok: false });
    expect(mergeTagDraft([], '流行\n古风', 5, 20)).toEqual({ ok: false });
  });

  it('渲染已有标签胶囊、移除按钮、推荐标签、提示与输入框', () => {
    const html = renderToStaticMarkup(
      <TagInput
        label={copy.tagLabel}
        value={['流行', '古风']}
        onChange={() => undefined}
        maxTags={COMMUNITY_TAG_LIMIT}
        maxTagLength={20}
        invalidMessage={copy.invalidTags}
        removeLabel={formatRemoveTagLabel}
        suggestions={COMMUNITY_TAG_SUGGESTIONS}
        suggestionsLabel={copy.tagSuggestionsLabel}
        addLabel={formatAddTagLabel}
        placeholder={copy.tagPlaceholder}
        hint={copy.tagHint}
      />,
    );
    expect(html).toContain(copy.tagLabel);
    expect(html).toContain('aria-hidden="true">#</span>');
    expect(html).toContain('>流行<');
    expect(html).toContain('>古风<');
    expect(html).toContain(`aria-label="${formatRemoveTagLabel('流行')}"`);
    expect(html).toContain(`aria-label="${formatAddTagLabel('洞箫')}"`);
    expect(html).not.toContain(`aria-label="${formatAddTagLabel('流行')}"`);
    expect(html).toContain(copy.tagPlaceholder);
    expect(html).toContain(copy.tagHint);
    expect(html).toContain('type="text"');
    expect(html).not.toContain('autofocus');

    const focused = renderToStaticMarkup(
      <TagInput
        label={copy.tagLabel}
        value={[]}
        onChange={() => undefined}
        maxTags={COMMUNITY_TAG_LIMIT}
        maxTagLength={20}
        invalidMessage={copy.invalidTags}
        removeLabel={formatRemoveTagLabel}
        autoFocus
      />,
    );
    expect(focused).toContain('autofocus=""');
  });

  it('展示匹配已有标签，并避免与推荐标签重复', () => {
    const html = renderToStaticMarkup(
      <TagInput
        label={copy.tagLabel}
        value={['古风']}
        onChange={() => undefined}
        maxTags={COMMUNITY_TAG_LIMIT}
        maxTagLength={20}
        invalidMessage={copy.invalidTags}
        removeLabel={formatRemoveTagLabel}
        suggestions={['流行', '洞箫']}
        suggestionsLabel={copy.tagSuggestionsLabel}
        matches={['流行', '古风']}
        matchesLabel={copy.tagMatchesLabel}
        addLabel={formatAddTagLabel}
      />,
    );
    expect(html).toContain(copy.tagMatchesLabel);
    expect(html.match(new RegExp(`aria-label="${formatAddTagLabel('流行')}"`, 'g'))).toHaveLength(1);
    expect(html).not.toContain(`aria-label="${formatAddTagLabel('古风')}"`);
    expect(html).toContain(`aria-label="${formatAddTagLabel('洞箫')}"`);
  });

  it('匹配加载中与无匹配时展示对应提示', () => {
    const base = {
      label: copy.tagLabel,
      value: [] as string[],
      onChange: () => undefined,
      maxTags: COMMUNITY_TAG_LIMIT,
      maxTagLength: 20,
      invalidMessage: copy.invalidTags,
      removeLabel: formatRemoveTagLabel,
      matchesLabel: copy.tagMatchesLabel,
      matchesSearchingMessage: copy.tagSearching,
      matchesEmptyMessage: copy.tagNoMatches,
    };
    const loading = renderToStaticMarkup(<TagInput {...base} matchesLoading />);
    expect(loading).toContain(copy.tagSearching);
    expect(loading).not.toContain(copy.tagNoMatches);
  });
});


describe('全局标签组合框', () => {
  it('默认展示请输入标签输入框与下拉列表容器', () => {
    const html = renderToStaticMarkup(
      <TagCombobox
        placeholder={copy.tagInlinePlaceholder}
        searchTags={async () => []}
        maxTagLength={20}
        maxTags={5}
        onPick={() => undefined}
        loadingText={copy.tagInlineLoading}
        emptyText={copy.tagInlineEmpty}
        createLabel={copy.tagInlineCreate}
        invalidMessage={copy.tagInlineInvalid}
        optionsLabel={copy.tagInlineOptionsLabel}
        autoFocus
      />,
    );
    expect(html).toContain('role="combobox"');
    expect(html).toContain(`placeholder="${copy.tagInlinePlaceholder}"`);
    expect(html).toContain('autofocus=""');
    expect(html).toContain('role="listbox"');
    expect(html).toContain(copy.tagInlineOptionsLabel);
    expect(html).toContain(copy.tagInlineLoading);
  });
});

describe('社区 Tag 展示', () => {
  it('renders hash-prefixed chips with an accessible group label', () => {
    const html = renderToStaticMarkup(<CommunityTagList tags={['流行', '古风']} />);
    expect(html).toContain(`aria-label="${copy.tagsAriaLabel}"`);
    expect(html).toContain('aria-hidden="true">#</span>');
    expect(html).toContain('>流行<');
    expect(html).toContain('>古风<');
  });

  it('renders nothing when tags are missing or empty', () => {
    expect(renderToStaticMarkup(<CommunityTagList tags={[]} />)).toBe('');
    expect(renderToStaticMarkup(<CommunityTagList />)).toBe('');
    expect(renderToStaticMarkup(<CommunityTagList tags={null} />)).toBe('');
  });
});

describe('社区 Tag 筛选条', () => {
  it('renders all option and tag chips with the active tag pressed', () => {
    const html = renderToStaticMarkup(
      <CommunityTagFilter tags={['流行', '古风']} activeTag="古风" onSelect={() => undefined} />,
    );
    expect(html).toContain(`aria-label="${copy.tagFilterLabel}"`);
    expect(html).toContain(copy.tagFilterAll);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('>#</span>古风<');
    expect(html).toContain('>#</span>流行<');
    expect(html).not.toContain(`>#</span>${copy.tagFilterAll}<`);
  });

  it('marks the all option pressed when no tag is selected', () => {
    const html = renderToStaticMarkup(
      <CommunityTagFilter tags={['流行']} onSelect={() => undefined} />,
    );
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain(copy.tagFilterAll);
    expect(html).toContain('aria-pressed="false"');
  });
});
