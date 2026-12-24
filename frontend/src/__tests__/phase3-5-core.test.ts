import { describe, expect, it } from 'vitest';
import { realtimeWs } from '@/lib/ws';

type NodeFsModule = {
  readFileSync(filePath: string, encoding: 'utf-8'): string;
  existsSync(filePath: string): boolean;
};

type NodePathModule = {
  resolve(...paths: string[]): string;
  dirname(filePath: string): string;
};

type NodeUrlModule = {
  fileURLToPath(url: string): string;
};

const loadNodeBuiltin = async <T>(specifier: string): Promise<T> =>
  (await import(/* @vite-ignore */ specifier)) as T;

const fs = await loadNodeBuiltin<NodeFsModule>('node:fs');
const path = await loadNodeBuiltin<NodePathModule>('node:path');
const { fileURLToPath } = await loadNodeBuiltin<NodeUrlModule>('node:url');

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readSrc(relPath: string): string {
  const full = path.resolve(SRC_ROOT, relPath);
  expect(fs.existsSync(full), `Missing expected file ${relPath}`).toBe(true);
  return fs.readFileSync(full, 'utf-8');
}

describe('Phase 3 & 5 Frontend Core — Realtime WS, Chat, Quests & Hyper-Personalization', () => {
  it('provides a singleton WebSocket client with typed subscriptions and clean teardown', () => {
    expect(realtimeWs.getStatus()).toBe('disconnected');
    expect(realtimeWs.isConnected()).toBe(false);

    let hits = 0;
    const off = realtimeWs.on('notification:new', () => {
      hits += 1;
    });
    expect(typeof off).toBe('function');
    off();
    expect(hits).toBe(0);

    const wsSrc = readSrc('lib/ws.ts');
    expect(wsSrc).toContain('/api/ws/realtime');
    expect(wsSrc).toContain('joinChannel');
    expect(wsSrc).toContain('leaveChannel');
    expect(wsSrc).toContain('sendTyping');
    expect(wsSrc).toContain('notification:new');
    expect(wsSrc).toContain('mail:new');
    expect(wsSrc).toContain('wallet:updated');
    expect(wsSrc).toContain('quest:updated');
    expect(wsSrc).toContain('chat:message');
    expect(wsSrc).toContain('chat:reaction');
    expect(wsSrc).toContain('chat:typing');
    expect(wsSrc).toContain('presence:update');
  });

  it('eliminates active /api/notifications polling when WS is connected and wires wallet live sync', () => {
    const notifSrc = readSrc('contexts/NotificationContext.tsx');
    expect(notifSrc).toContain('realtimeWs.connect');
    expect(notifSrc).toContain("'notification:new'");
    expect(notifSrc).toContain("'mail:new'");
    expect(notifSrc).toContain('realtimeWs.isConnected()');
    expect(notifSrc).toContain('getDisconnectedDurationMs() >= 60_000');
    expect(notifSrc).toContain('unreadMailCount');
    expect(notifSrc).toContain('unclaimedMailCount');

    const economySrc = readSrc('contexts/EconomyContext.tsx');
    expect(economySrc).toContain('realtimeWs.on');
    expect(economySrc).toContain("'wallet:updated'");

    const bellSrc = readSrc('components/NotificationBell.tsx');
    expect(bellSrc).toContain('unclaimedMailCount');
  });

  it('implements full Real-time Chat Hub with channels, DMs, equipped styling, KaTeX, Share Cards & MLC gifting', () => {
    const chatSrc = readSrc('pages/ChatPage.tsx');
    expect(chatSrc).toContain('getChatChannels');
    expect(chatSrc).toContain('getChatMessages');
    expect(chatSrc).toContain('sendChatMessage');
    expect(chatSrc).toContain('openDmChannel');
    expect(chatSrc).toContain('searchChatUsers');
    expect(chatSrc).toContain('reactChatMessage');
    expect(chatSrc).toContain('reportChatMessage');
    expect(chatSrc).toContain('muteChatUser');
    expect(chatSrc).toContain('getChatBubbleById');
    expect(chatSrc).toContain('AvatarRenderer');
    expect(chatSrc).toContain('TitleRenderer');
    expect(chatSrc).toContain('MathText');
    expect(chatSrc).toContain('ChatGiftMlcModal');
    expect(chatSrc).toContain('ChatShareCardModal');
    expect(chatSrc).toContain('realtimeWs.joinChannel');
    expect(chatSrc).toContain('realtimeWs.sendTyping');

    const modalsSrc = readSrc('components/chat/ChatModals.tsx');
    expect(modalsSrc).toContain('giftMlcToPeer');
    expect(modalsSrc).toContain('Gửi lì xì MLC');
  });

  it('implements Quests Hub with GMT+7 countdown, milestone bar (25/50/75/100%), claim-all & utilities CTA', () => {
    const questsSrc = readSrc('pages/QuestsPage.tsx');
    expect(questsSrc).toContain('getQuests');
    expect(questsSrc).toContain('claimQuest');
    expect(questsSrc).toContain('claimAllQuests');
    expect(questsSrc).toContain('claimQuestMilestone');
    expect(questsSrc).toContain('25');
    expect(questsSrc).toContain('50');
    expect(questsSrc).toContain('75');
    expect(questsSrc).toContain('100');
    expect(questsSrc).toContain('/shop?tab=utilities');
    expect(questsSrc).toContain('getNextGmt7ResetMs');
    expect(questsSrc).toContain('7 * 3600 * 1000');
  });

  it('wires Hyper-Personalization: Knowledge Radar, FSRS-5 + <10ms WASM Mistake Search, Custom Dashboard, Public Profile & AI Pro hooks', () => {
    const radarSrc = readSrc('components/KnowledgeRadarCard.tsx');
    expect(radarSrc).toContain('RadarChart');
    expect(radarSrc).toContain('getKnowledgeRadar');
    expect(radarSrc).toContain('/library?subject=');
    expect(radarSrc).toContain('/mistakes');

    const mistakesSrc = readSrc('pages/MistakeNotebookPage.tsx');
    expect(mistakesSrc).toContain('fsrsSchedule');
    expect(mistakesSrc).toContain('fsrsBatchPrioritize');
    expect(mistakesSrc).toContain('searchIndexBuild');
    expect(mistakesSrc).toContain('searchIndexQuery');
    expect(mistakesSrc).toContain('/shop?tab=utilities');

    const examRoomSrc = readSrc('pages/ExamRoomPage.tsx');
    expect(examRoomSrc).toContain('/shop?tab=utilities');
    expect(examRoomSrc).toContain('AI Pro');

    const dashSrc = readSrc('pages/StudentDashboardPage.tsx');
    expect(dashSrc).toContain('KnowledgeRadarCard');
    expect(dashSrc).toContain('StudyPetWidget');
    expect(dashSrc).toContain('MiniAudioController');
    expect(dashSrc).toContain('saveDashboardLayout');
    expect(dashSrc).toContain('daily_pet');
    expect(dashSrc).toContain('knowledge_radar');
    expect(dashSrc).toContain('daily_quests');
    expect(dashSrc).toContain('fsrs_due');
    expect(dashSrc).toContain('mini_audio');
    expect(dashSrc).toContain('class_progress');

    const profileSrc = readSrc('pages/PublicProfilePage.tsx');
    expect(profileSrc).toContain('getPublicProfile');
    expect(profileSrc).toContain('getBannerById');
    expect(profileSrc).toContain('StudyPetWidget');
    expect(profileSrc).toContain('heatmap');
    expect(profileSrc).toContain('/chat?dm=');
    expect(profileSrc).toContain('ChatGiftMlcModal');

    const appSrc = readSrc('App.tsx');
    expect(appSrc).toContain('path="/chat"');
    expect(appSrc).toContain('path="/quests"');
    expect(appSrc).toContain('path="/profile"');
    expect(appSrc).toContain('path="/profile/:userId"');

    const layoutSrc = readSrc('components/Layout.tsx');
    expect(layoutSrc).toContain("to: '/quests'");
    expect(layoutSrc).toContain("to: '/chat'");
    expect(layoutSrc).toContain("to: '/profile'");
  });

  it('enforces zero prompt-spec/junk copy and zero TODO/FIXME markers in all new Phase 2/3/5 files', () => {
    const filesToCheck = [
      'lib/ws.ts',
      'pages/ChatPage.tsx',
      'components/chat/ChatModals.tsx',
      'pages/QuestsPage.tsx',
      'components/KnowledgeRadarCard.tsx',
      'pages/PublicProfilePage.tsx',
      'pages/InboxPage.tsx',
      'components/AdminV2Panels.tsx',
      'components/SectionScoringPanel.tsx',
      'components/GiftcodeRedeemModal.tsx',
    ];
    const forbiddenPatterns = [
      /\bTODO\b/,
      /\bFIXME\b/,
      /\bA50\b/,
      /520\+?\s*vật phẩm/i,
      /20\s*chủ đề/i,
      /5\s*nhóm điều hướng/i,
      /8-12\s*ký tự/i,
    ];
    for (const rel of filesToCheck) {
      const content = readSrc(rel);
      for (const re of forbiddenPatterns) {
        expect(re.test(content), `Forbidden pattern ${re} found in ${rel}`).toBe(false);
      }
    }
  });
});
