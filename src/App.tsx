import React, { Suspense, lazy, useEffect } from 'react';
import { AppErrorBoundary } from './ui/AppErrorBoundary';
import { soundDirector } from './audio/SoundDirector';
import { flushPendingSave } from './store/savePersistence';
import { useGameStore } from './store/useGameStore';
import { HomeLobby } from './ui/HomeLobby';

const loadBattleScreenModule = () => import('./ui/BattleScreen');
const BattleScreen = lazy(() =>
  loadBattleScreenModule().then((m) => ({ default: m.BattleScreen })),
);

// v7.1: warm the battle chunk (Pixi + engine) while the player browses the lobby, so the first
// "开始冒险" tap doesn't wait on a network/disk fetch
if (typeof window !== 'undefined') {
  const warm = () => {
    void loadBattleScreenModule().catch(() => {});
  };
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => number })
    .requestIdleCallback;
  window.setTimeout(() => (idle ? idle(warm) : warm()), 1500);
}
const CodexModal = lazy(() =>
  import('./ui/CodexModal').then((m) => ({ default: m.CodexModal })),
);
const SettingsModal = lazy(() =>
  import('./ui/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const QuickInspectPopover = lazy(() =>
  import('./ui/QuickInspectPopover').then((m) => ({
    default: m.QuickInspectPopover,
  })),
);
const TutorialOverlay = lazy(() =>
  import('./ui/TutorialOverlay').then((m) => ({ default: m.TutorialOverlay })),
);

type NativeBridgeWindow = Window & {
  __arcaneHandleBack?: () => boolean;
  __arcaneAppVisibility?: (inForeground: boolean) => void;
};

export const App: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const soundMuted = useGameStore((s) => s.save.soundMuted);
  const bgmMuted = useGameStore((s) => s.save.bgmMuted);
  const sfxMuted = useGameStore((s) => s.save.sfxMuted);
  const hapticsEnabled = useGameStore((s) => s.save.hapticsEnabled);
  const tutorialStep = useGameStore((s) => s.save.tutorialStep);
  const codexOpen = useGameStore((s) => s.codexOpen);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const quickInspectEntryId = useGameStore((s) => s.quickInspectEntryId);

  useEffect(() => {
    document.title = '秘术弹珠法师';
  }, []);

  useEffect(() => {
    soundDirector.setConfig({
      muted: Boolean((bgmMuted ?? soundMuted) && (sfxMuted ?? soundMuted)),
      bgmMuted: bgmMuted ?? soundMuted,
      sfxMuted: sfxMuted ?? soundMuted,
      haptics: hapticsEnabled,
    });
  }, [bgmMuted, sfxMuted, soundMuted, hapticsEnabled]);

  useEffect(() => {
    if (screen === 'home') {
      soundDirector.setLobbyMusic();
    } else {
      const run = useGameStore.getState().activeRun;
      if (run) {
        const isBossWave =
          run.mode === 'daily_bounty' || run.monsters.some((m) => m.isBoss);
        soundDirector.setBattleMusicContext(run.realmId, isBossWave, run.mode);
      } else {
        soundDirector.startBgm('battle');
      }
    }
  }, [screen]);

  useEffect(() => {
    const unlockAudio = () => {
      soundDirector.unlock();
      if (useGameStore.getState().screen === 'home' && !soundDirector.getActiveSuite()) {
        soundDirector.setLobbyMusic();
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
    };
  }, []);

  // Native Android Back gesture & foreground/background visibility bridge
  useEffect(() => {
    const win = window as NativeBridgeWindow;

    win.__arcaneAppVisibility = (inForeground: boolean) => {
      window.dispatchEvent(
        new CustomEvent<boolean>('arcane-app-visibility', { detail: inForeground }),
      );
      if (!inForeground) {
        flushPendingSave();
      }
      soundDirector.setAppForegroundState(inForeground);
    };

    win.__arcaneHandleBack = (): boolean => {
      const st = useGameStore.getState();
      if (st.quickInspectEntryId) {
        st.closeQuickInspect();
        return true;
      }
      if (st.settingsOpen) {
        st.closeSettings();
        return true;
      }
      if (st.codexOpen) {
        st.closeCodex();
        return true;
      }

      const backEvent = new CustomEvent('arcane-back-press', { cancelable: true });
      const notCancelled = window.dispatchEvent(backEvent);
      if (!notCancelled) {
        return true;
      }

      if (st.screen === 'home' && st.activeTab !== 'adventure') {
        st.setActiveTab('adventure');
        return true;
      }
      return false;
    };

    return () => {
      delete win.__arcaneAppVisibility;
      delete win.__arcaneHandleBack;
    };
  }, []);

  const shouldMountTutorial =
    tutorialStep !== 'completed' &&
    (screen === 'battle' || tutorialStep === 'step5_gear_upgrade');

  return (
    <div className="relative flex h-dvh w-full items-center justify-center overflow-hidden bg-[#050711]">
      <div className="relative h-full w-full max-w-[480px] overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.85)]">
        <div key={screen} className="animate-screen-enter h-full w-full">
          {screen === 'battle' ? (
            <AppErrorBoundary scope="battle">
              <Suspense fallback={null}>
                <BattleScreen />
              </Suspense>
            </AppErrorBoundary>
          ) : (
            <HomeLobby />
          )}
        </div>
        {shouldMountTutorial && (
          <Suspense fallback={null}>
            <TutorialOverlay />
          </Suspense>
        )}
        {codexOpen && (
          <Suspense fallback={null}>
            <CodexModal />
          </Suspense>
        )}
        {settingsOpen && (
          <Suspense fallback={null}>
            <SettingsModal />
          </Suspense>
        )}
        {quickInspectEntryId && (
          <Suspense fallback={null}>
            <QuickInspectPopover />
          </Suspense>
        )}
      </div>
    </div>
  );
};

export default App;
