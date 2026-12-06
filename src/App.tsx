import React, { useEffect } from 'react';
import { soundDirector } from './audio/SoundDirector';
import { useGameStore } from './store/useGameStore';
import { BattleScreen } from './ui/BattleScreen';
import { CodexModal } from './ui/CodexModal';
import { HomeLobby } from './ui/HomeLobby';
import { QuickInspectPopover } from './ui/QuickInspectPopover';
import { SettingsModal } from './ui/SettingsModal';
import { TutorialOverlay } from './ui/TutorialOverlay';

type NativeBridgeWindow = Window & {
  __arcaneHandleBack?: () => boolean;
  __arcaneAppVisibility?: (inForeground: boolean) => void;
};

export const App: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const soundMuted = useGameStore((s) => s.save.soundMuted);
  const hapticsEnabled = useGameStore((s) => s.save.hapticsEnabled);

  useEffect(() => {
    document.title = '秘术弹珠法师';
  }, []);

  useEffect(() => {
    soundDirector.setConfig({ muted: soundMuted, haptics: hapticsEnabled });
  }, [soundMuted, hapticsEnabled]);

  useEffect(() => {
    soundDirector.startBgm(screen === 'battle' ? 'battle' : 'lobby');
  }, [screen]);

  useEffect(() => {
    const unlockOnce = () => {
      soundDirector.unlock();
      soundDirector.startBgm(useGameStore.getState().screen === 'battle' ? 'battle' : 'lobby');
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
    };
  }, []);

  // Native Android Back gesture & foreground/background visibility bridge
  useEffect(() => {
    const win = window as NativeBridgeWindow;

    win.__arcaneAppVisibility = (inForeground: boolean) => {
      soundDirector.setAppForegroundState(inForeground);
      window.dispatchEvent(
        new CustomEvent<boolean>('arcane-app-visibility', { detail: inForeground }),
      );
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

  return (
    <div className="relative flex h-dvh w-full items-center justify-center overflow-hidden bg-[#050711]">
      <div className="relative h-full w-full max-w-[480px] overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.85)]">
        <div key={screen} className="animate-screen-enter h-full w-full">
          {screen === 'battle' ? <BattleScreen /> : <HomeLobby />}
        </div>
        <TutorialOverlay />
        <CodexModal />
        <SettingsModal />
        <QuickInspectPopover />
      </div>
    </div>
  );
};

export default App;
