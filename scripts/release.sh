#!/bin/bash

# 版本发布脚本
# 用法: ./scripts/release.sh [patch|minor|major|X.Y.Z] [--yes] [--issue=N] [--no-push]
#
# 流程：确认版本号 → 处理未提交内容 → 更新版本/CHANGELOG → 质量门禁 → 构建
#      → 提交并创建版本分支 → 推送分支与版本分支到 origin。
# 工作区有未提交内容时会询问是否先提交；--yes 模式不会自动提交，直接中止。
# --no-push 只完成本地提交和版本分支，不推送，适合发布前本地验证。

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 解析参数
VERSION_TYPE=""
AUTO_YES=false
ISSUE_REFERENCE=""
NO_PUSH=false

for arg in "$@"; do
  case $arg in
    patch|minor|major)
      VERSION_TYPE="$arg"
      ;;
    [0-9]*.[0-9]*.[0-9]*)
      VERSION_TYPE="$arg"
      ;;
    --issue=*)
      ISSUE_REFERENCE="${arg#--issue=}"
      [[ "$ISSUE_REFERENCE" =~ ^[1-9][0-9]*$ ]] || { echo "无效的 issue 编号"; exit 1; }
      ;;
    --yes|-y)
      AUTO_YES=true
      ;;
    --no-push)
      NO_PUSH=true
      ;;
    *)
      echo "不支持的参数: $arg"; exit 1
      ;;
  esac
done

VERSION_TYPE=${VERSION_TYPE:-patch}

BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [[ "$BRANCH" == "HEAD" ]]; then
  echo -e "${RED}❌ 当前处于 detached HEAD，请切换到发布分支后重试${NC}"; exit 1
fi

if [[ "$NO_PUSH" == false ]] && ! git remote get-url origin >/dev/null 2>&1; then
  echo -e "${RED}❌ 未配置 origin 远程仓库，无法推送${NC}"; exit 1
fi

echo -e "${GREEN}📦 开始版本发布流程...${NC}"
echo ""

version_gt() {
  node -e 'const a=process.argv[1].split(".").map(Number), b=process.argv[2].split(".").map(Number); const i=a.findIndex((n,i)=>n!==b[i]); process.exit(i>=0 && a[i]>b[i] ? 0 : 1)' "$1" "$2"
}

# 1. 获取当前版本与 docs/ 最高文档版本
CURRENT_VERSION=$(node -p "require('./package.json').version")
DOC_VERSION=$(node -e '
const fs = require("fs");
const versions = fs.readdirSync("docs")
  .map(name => /^v(\d+\.\d+\.\d+)-.*\.md$/.exec(name))
  .filter(Boolean)
  .map(match => match[1]);
const compare = (a, b) => {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};
versions.sort(compare);
process.stdout.write(versions.length ? versions[versions.length - 1] : "");
')
echo -e "${GREEN}📌 当前版本: ${CURRENT_VERSION}${NC}"
if [[ -n "$DOC_VERSION" ]]; then
  echo -e "${GREEN}📄 文档最高版本: v${DOC_VERSION}${NC}"
fi

# 2. 计算新版本号：跟随 docs/ 最高版本，可跳过中间版本
IFS='.' read -r -a VERSION_PARTS <<< "$CURRENT_VERSION"
MAJOR=${VERSION_PARTS[0]}
MINOR=${VERSION_PARTS[1]}
PATCH=${VERSION_PARTS[2]}

if [[ "$VERSION_TYPE" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  NEW_VERSION="$VERSION_TYPE"
  if [[ -n "$DOC_VERSION" ]] && version_gt "$DOC_VERSION" "$NEW_VERSION"; then
    echo -e "${RED}❌ 目标版本 ${NEW_VERSION} 低于 docs/ 最高文档版本 v${DOC_VERSION}${NC}"
    echo "   发布版本需跟随文档版本，可显式指定 v${DOC_VERSION} 或更高版本"
    exit 1
  fi
else
  case $VERSION_TYPE in
    major)
      MAJOR=$((MAJOR + 1))
      MINOR=0
      PATCH=0
      ;;
    minor)
      MINOR=$((MINOR + 1))
      PATCH=0
      ;;
    patch)
      PATCH=$((PATCH + 1))
      ;;
    *)
      echo -e "${RED}❌ 无效的版本类型: $VERSION_TYPE${NC}"
      echo "   支持的类型: patch, minor, major"
      exit 1
      ;;
  esac
  NEW_VERSION="$MAJOR.$MINOR.$PATCH"
  if [[ -n "$DOC_VERSION" ]] && version_gt "$DOC_VERSION" "$NEW_VERSION"; then
    echo "📄 文档已到 v${DOC_VERSION}，跳过 v${NEW_VERSION}，发布会使用 v${DOC_VERSION}"
    NEW_VERSION="$DOC_VERSION"
  fi
fi

if ! version_gt "$NEW_VERSION" "$CURRENT_VERSION"; then
  echo "目标版本必须高于当前版本"; exit 1
fi
if git rev-parse -q --verify "refs/heads/v$NEW_VERSION" >/dev/null || git rev-parse -q --verify "refs/tags/v$NEW_VERSION" >/dev/null; then
  echo "版本分支 v$NEW_VERSION 已存在"; exit 1
fi
# 先确认发布说明完整，避免改完版本号才发现缺少说明。
node <<'NODE'
const fs = require('fs');
const text = fs.readFileSync('CHANGELOG.md', 'utf8');
const marker = '## [Unreleased]';
const start = text.indexOf(marker);
const next = text.indexOf('\n## [', start + marker.length);
if (start < 0 || !text.slice(start + marker.length, next < 0 ? undefined : next).trim()) {
  throw new Error('请先填写 CHANGELOG [Unreleased]');
}
NODE

echo -e "${GREEN}🎯 新版本: ${NEW_VERSION}${NC}"
echo ""

# 4. 确认发布（--yes 时跳过）
if [[ "$AUTO_YES" == false ]]; then
  read -p "确认发布版本 ${NEW_VERSION}？(y/N) " -r
  if [[ ! $REPLY =~ ^[Yy] ]]; then
    echo -e "${RED}❌ 发布已取消${NC}"
    exit 1
  fi
fi

echo ""
echo -e "${GREEN}🔍 检查工作区...${NC}"

# 5. 工作区有未提交内容时，先询问是否提交
if [[ -n "$(git status --porcelain)" ]]; then
  echo -e "${YELLOW}⚠️  工作区有未提交内容：${NC}"
  git status --short
  echo ""

  if [[ "$AUTO_YES" == true ]]; then
    echo -e "${RED}❌ --yes 模式不会自动提交工作区改动，请先提交后重试${NC}"
    exit 1
  fi

  read -p "是否先提交这些改动？(y/N) " -r
  if [[ ! $REPLY =~ ^[Yy] ]]; then
    echo -e "${RED}❌ 发布已取消；请先处理工作区改动后重试${NC}"
    exit 1
  fi

  read -p "提交信息 (默认: chore: 发布前提交): " -r COMMIT_MESSAGE
  COMMIT_MESSAGE=${COMMIT_MESSAGE:-"chore: 发布前提交"}
  git add -A
  git commit -m "$COMMIT_MESSAGE"

  echo -e "${GREEN}✅ 工作区改动已提交${NC}"
else
  echo -e "${GREEN}✅ 工作区干净${NC}"
fi

echo ""
echo -e "${GREEN}🔧 更新版本号...${NC}"

# 6. 更新根 package.json
sed -i.bak "s/\"version\": \"$CURRENT_VERSION\"/\"version\": \"$NEW_VERSION\"/" package.json && rm package.json.bak

# 7. 更新子包 package.json
sed -i.bak "s/\"version\": \"$CURRENT_VERSION\"/\"version\": \"$NEW_VERSION\"/" packages/core/package.json && rm packages/core/package.json.bak
sed -i.bak "s/\"version\": \"$CURRENT_VERSION\"/\"version\": \"$NEW_VERSION\"/" apps/web/package.json && rm apps/web/package.json.bak

# 8. 更新 config.ts 里的版本号和日期
echo -e "${GREEN}📝 更新 config.ts 版本号和日期...${NC}"
TODAY_CN=$(TZ=Asia/Shanghai date +%Y年%m月%d日)
sed -i.bak "s/HELP_PAGE_VERSION = '.*'/HELP_PAGE_VERSION = 'v$NEW_VERSION'/" apps/web/src/config.ts && rm apps/web/src/config.ts.bak
sed -i.bak "s/HELP_PAGE_UPDATED_DATE = '.*'/HELP_PAGE_UPDATED_DATE = '$TODAY_CN'/" apps/web/src/config.ts && rm apps/web/src/config.ts.bak

echo -e "${GREEN}✅ 版本号已更新${NC}"
echo ""

# 9. 更新 CHANGELOG
echo -e "${GREEN}📝 更新 CHANGELOG...${NC}"

TODAY=$(TZ=Asia/Shanghai date +%Y-%m-%d)
NEW_VERSION="$NEW_VERSION" RELEASE_DATE="$TODAY" node <<'NODE'
const fs = require('fs');
const path = 'CHANGELOG.md';
const text = fs.readFileSync(path, 'utf8');
const marker = '## [Unreleased]';
const start = text.indexOf(marker);
const next = text.indexOf('\n## [', start + marker.length);
const content = text.slice(start + marker.length, next < 0 ? undefined : next).trim();
const previous = next < 0 ? '' : text.slice(next).trimStart();
fs.writeFileSync(path, text.slice(0, start) + marker + '\n\n## [' + process.env.NEW_VERSION + '] - ' + process.env.RELEASE_DATE + '\n\n' + content + '\n\n' + previous);
NODE

echo -e "${GREEN}✅ CHANGELOG 已更新${NC}"
echo ""

# 10. 运行测试
echo -e "${GREEN}🧪 运行测试...${NC}"
pnpm lint
pnpm build:core
pnpm test

echo -e "${GREEN}✅ 测试通过${NC}"
echo ""

# 11. 构建
echo -e "${GREEN}🏗️  构建项目...${NC}"
pnpm build

echo -e "${GREEN}✅ 构建完成${NC}"
echo ""

# 12. 仅提交版本文件，生成发布 commit
echo -e "${GREEN}📤 提交发布内容...${NC}"
git add -- package.json packages/core/package.json apps/web/package.json apps/web/src/config.ts CHANGELOG.md

if [[ -n "$ISSUE_REFERENCE" ]]; then
  git commit -m "chore: release v${NEW_VERSION}" -m "Refs #${ISSUE_REFERENCE}"
else
  git commit -m "chore: release v${NEW_VERSION}"
fi
git branch "v${NEW_VERSION}"

echo -e "${GREEN}✅ Git commit + 版本分支完成${NC}"
echo ""

# 13. 推送分支与版本分支（原子推送，避免只推上去一半）
if [[ "$NO_PUSH" == true ]]; then
  echo -e "${YELLOW}⏭️  已跳过推送（--no-push）${NC}"
  echo ""
  echo "📋 本地 commit 和版本分支 v${NEW_VERSION} 已就绪，确认无误后手动推送："
  echo "   git push --atomic origin ${BRANCH} refs/heads/v${NEW_VERSION}"
  echo ""
else
  echo -e "${GREEN}🚀 推送到 origin/${BRANCH}...${NC}"
  git push --atomic origin "$BRANCH" "refs/heads/v${NEW_VERSION}"

  echo -e "${GREEN}✅ 代码与版本分支已推送到远程${NC}"
  echo ""
fi

# 14. 完成
if [[ "$NO_PUSH" == true ]]; then
  echo -e "${GREEN}🎉 版本 ${NEW_VERSION} 已在本地完成（未推送）${NC}"
else
  echo -e "${GREEN}🎉 版本 ${NEW_VERSION} 发布完成！${NC}"
  echo ""
  echo "📋 已推送 origin/${BRANCH} 和版本分支 v${NEW_VERSION}"
  echo "   （版本分支会触发 Web 构建和部署）"
fi
echo ""
