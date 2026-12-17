import { describe, expect, it } from 'vitest';
import {
  communityScorePath,
  legacyEditPathToScore,
  libraryScorePath,
  myScorePath,
  parseScoreRoute,
  scoreNewPath,
} from '../services/scoreRoutes';

const communityId = '12345678-1234-1234-1234-1234567890ab';
const libraryId = 'l_mxpsrp0s4c7f';
const bambooId = 'l_mxpsrp0r9hl2';

describe('曲谱直达路由', () => {
  it('生成统一使用 /score 的稳定地址', () => {
    expect(scoreNewPath()).toBe('/score');
    expect(myScorePath('m_00lq9z5k4f2a')).toBe('/score/m_00lq9z5k4f2a');
    expect(libraryScorePath('examples', libraryId)).toBe(`/score/library/examples/${libraryId}`);
    expect(communityScorePath('c_00lq9z5k0001')).toBe('/score/community/c_00lq9z5k0001');
    expect(communityScorePath(communityId)).toBe(`/score/community/${communityId}`);
  });

  it('解析新建、我的谱子、曲谱库和社区来源', () => {
    expect(parseScoreRoute('/score')).toEqual({ kind: 'new' });
    expect(parseScoreRoute('/score/')).toEqual({ kind: 'new' });
    expect(parseScoreRoute('/score/m_00lq9z5k4f2a')).toEqual({ kind: 'local', id: 'm_00lq9z5k4f2a' });
    expect(parseScoreRoute(`/score/library/bamboo/${bambooId}`)).toEqual({
      kind: 'library', categoryId: 'bamboo', scoreId: bambooId,
    });
    expect(parseScoreRoute('/score/community/c_00lq9z5k0001')).toEqual({ kind: 'community', id: 'c_00lq9z5k0001' });
    expect(parseScoreRoute(`/score/community/${communityId}`)).toEqual({ kind: 'community', id: communityId });
  });

  it('特殊字符 ID 可往返编码，非法路径和编码回到未知路由', () => {
    const id = '谱/1?x=1';
    expect(myScorePath(id)).toBe('/score/%E8%B0%B1%2F1%3Fx%3D1');
    expect(parseScoreRoute(myScorePath(id))).toEqual({ kind: 'local', id });
    expect(parseScoreRoute('/score/library/%E4%BE%8B%20a%2Fb')).toEqual({ kind: 'unknown' });
    expect(parseScoreRoute('/score/%E0%A4%A')).toEqual({ kind: 'unknown' });
    expect(parseScoreRoute('/score/library/examples/')).toEqual({ kind: 'unknown' });
    expect(parseScoreRoute('/score/community')).toEqual({ kind: 'local', id: 'community' });
    expect(parseScoreRoute('/other/score-1')).toEqual({ kind: 'unknown' });
  });

  it('旧 /edit 地址映射到 /score，同时保留嵌套路径', () => {
    expect(legacyEditPathToScore('/edit')).toBe('/score');
    expect(legacyEditPathToScore('/edit/m_00lq9z5k4f2a')).toBe('/score/m_00lq9z5k4f2a');
    expect(legacyEditPathToScore(`/edit/library/examples/${libraryId}`)).toBe(`/score/library/examples/${libraryId}`);
    expect(legacyEditPathToScore('/editor')).toBeNull();
    expect(legacyEditPathToScore('/score/m_00lq9z5k4f2a')).toBeNull();
  });
});
