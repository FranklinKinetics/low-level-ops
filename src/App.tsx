import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RadioAudio } from './audio/RadioAudio';
import { parseVoiceCommand, VoicePTTController } from './audio/VoicePTT';
import { DebriefScreen } from './components/DebriefScreen';
import { HAALStrip } from './components/HAALStrip';
import { HeadsDownDrawer } from './components/HeadsDownDrawer';
import { PreFlightScreen } from './components/PreFlightScreen';
import { TopBar } from './components/TopBar';
import { Windscreen } from './components/Windscreen';
import { WorkflowDeck } from './components/WorkflowDeck';
import { getRouteById, pickRandomRoute } from './engine/routes';
import { SimEngine } from './engine/SimEngine';
import type {
  AltitudeMode,
  DifficultyMode,
  DrawerTab,
  FiveTSubItems,
  InputMode,
  NextLegSubItems,
  SimSnapshot,
  TimeCompression,
} from './engine/types';

export default function App() {
  const audioRef = useRef<RadioAudio | null>(null);
  if (!audioRef.current) {
    audioRef.current = new RadioAudio();
  }

  const engine = useMemo(() => new SimEngine(), []);
  const [snap, setSnap] = useState<SimSnapshot>(() => engine.getSnapshot());
  const [selectedRouteId, setSelectedRouteId] = useState<string>('random');
  const voiceRef = useRef<VoicePTTController | null>(null);

  const dispatchVoiceActions = useCallback(
    (transcript: string) => {
      const actions = parseVoiceCommand(transcript);
      for (const act of actions) {
        switch (act.type) {
          case 'hack':
            engine.triggerHack();
            break;
          case 'haa':
            engine.triggerHaaCheck();
            break;
          case 'fiveTAll':
            engine.completeFiveTAll();
            break;
          case 'fiveTItem':
            if (act.value) engine.advanceFiveT(act.value as keyof FiveTSubItems);
            break;
          case 'haal':
            engine.acknowledgeHaalScan();
            break;
          case 'gsVisual':
            engine.completeGsCheck('visual');
            break;
          case 'gsRevise':
            engine.completeGsCheck('reviseEta');
            break;
          case 'gsFallback':
            engine.completeGsCheck('fallbackTiming');
            break;
          case 'opsFull':
            engine.completeOpsCheck('full');
            break;
          case 'opsCompressFuel':
            engine.completeOpsCheck('compressFuel');
            break;
          case 'tpAll':
            engine.completeTpBriefAll();
            break;
          case 'tpFallback':
            engine.advanceTpBrief('fallbackBigMed');
            break;
          case 'tpItem':
            if (act.value) engine.advanceTpBrief(act.value as 'big' | 'medium' | 'small');
            break;
          case 'nextLeg':
            engine.advanceNextLegPrep();
            break;
          case 'radioIgnore':
            engine.respondRadio('ignored');
            break;
          case 'radioConflict':
            engine.respondRadio('conflict');
            break;
          case 'radioPosition':
            engine.respondRadio('position');
            break;
          case 'hazardAck':
            engine.acknowledgeHazard();
            break;
          case 'openKneeboard':
            engine.setDrawerTab('kneeboard');
            break;
          case 'openSystems':
            engine.setDrawerTab('systems');
            break;
          case 'eyesUp':
            engine.setDrawerTab(null);
            break;
        }
      }
    },
    [engine],
  );

  // Wire engine callbacks & subscription
  useEffect(() => {
    const audio = audioRef.current!;
    engine.setCallbacks({
      onRadioCall: (call) => {
        audio.playRadioCall(call.message, call.isFactor);
      },
      onAlertTone: (kind) => {
        audio.playAlertTone(kind);
      },
    });
    const unsub = engine.subscribe(setSnap);
    return () => {
      unsub();
      engine.stopLoop();
      audio.stopSpeech();
    };
  }, [engine]);

  // Wire Voice PTT controller
  useEffect(() => {
    voiceRef.current = new VoicePTTController(
      (text, isFinal) => {
        engine.setVoiceState(true, text);
        if (isFinal) {
          dispatchVoiceActions(text);
        }
      },
      (listening) => {
        engine.setVoiceState(listening);
      },
    );
    return () => {
      voiceRef.current?.stop();
    };
  }, [engine, dispatchVoiceActions]);

  const voiceSupported = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
          .SpeechRecognition ||
          (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
            .webkitSpeechRecognition,
      ),
    [],
  );

  // Global cockpit hotkeys
  useEffect(() => {
    if (snap.phase !== 'flying') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      const key = e.key.toLowerCase();

      // Hold Space for Voice PTT when in Voice Mode
      if (e.code === 'Space' && snap.inputMode === 'voice') {
        e.preventDefault();
        if (!e.repeat) {
          voiceRef.current?.start();
        }
        return;
      }

      if (key === 'w' || e.key === 'ArrowUp') {
        e.preventDefault();
        engine.adjustAltitude(25);
      } else if (key === 's' || e.key === 'ArrowDown') {
        e.preventDefault();
        engine.adjustAltitude(-25);
      } else if (key === 'a' || e.key === 'ArrowLeft') {
        e.preventDefault();
        engine.adjustHeading(-5);
      } else if (key === 'd' || e.key === 'ArrowRight') {
        e.preventDefault();
        engine.adjustHeading(5);
      } else if (key === 'q') {
        e.preventDefault();
        engine.adjustThrottle(-5);
      } else if (key === 'e') {
        e.preventDefault();
        engine.adjustThrottle(5);
      } else if (key === '1') {
        engine.triggerHack();
      } else if (key === '2') {
        engine.triggerHaaCheck();
      } else if (key === '3') {
        engine.advanceFiveT();
      } else if (key === '4') {
        engine.acknowledgeHaalScan();
      } else if (key === '5') {
        const s = engine.getSnapshot();
        const denial = s.visualDenial?.active && s.visualDenial.target === 'gsCheck';
        engine.completeGsCheck(denial ? 'fallbackTiming' : 'visual');
      } else if (key === '6') {
        const s = engine.getSnapshot();
        engine.setDrawerTab(s.drawerTab === 'systems' ? null : 'systems');
      } else if (key === '7') {
        const s = engine.getSnapshot();
        const denial = s.visualDenial?.active && s.visualDenial.target === 'tpSmall';
        engine.advanceTpBrief(denial ? 'fallbackBigMed' : undefined);
      } else if (key === '8') {
        engine.advanceNextLegPrep();
      } else if (key === 'k') {
        const s = engine.getSnapshot();
        engine.setDrawerTab(s.drawerTab === 'kneeboard' ? null : 'kneeboard');
      } else if (key === 'y') {
        const s = engine.getSnapshot();
        engine.setDrawerTab(s.drawerTab === 'systems' ? null : 'systems');
      } else if (key === 'escape') {
        engine.setDrawerTab(null);
      } else if (key === 'p') {
        engine.togglePause();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && snap.inputMode === 'voice') {
        e.preventDefault();
        voiceRef.current?.stop();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [engine, snap.phase, snap.inputMode]);

  const handleLaunch = (overrideDiff?: DifficultyMode) => {
    audioRef.current?.unlock();
    const route = selectedRouteId === 'random' ? pickRandomRoute() : getRouteById(selectedRouteId);
    engine.startSortie({
      difficulty: overrideDiff ?? snap.difficulty,
      timeCompression: snap.timeCompression,
      route,
    });
  };

  const handleRetrySame = () => {
    audioRef.current?.unlock();
    engine.startSortie({
      difficulty: snap.difficulty,
      timeCompression: snap.timeCompression,
      route: snap.route,
    });
  };

  const handleEscalate = (nextDiff: DifficultyMode) => {
    audioRef.current?.unlock();
    engine.startSortie({
      difficulty: nextDiff,
      timeCompression: snap.timeCompression,
      route: pickRandomRoute(),
    });
  };

  if (snap.phase === 'preflight') {
    return (
      <PreFlightScreen
        difficulty={snap.difficulty}
        timeCompression={snap.timeCompression}
        inputMode={snap.inputMode}
        altitudeMode={snap.altitudeMode}
        selectedRouteId={selectedRouteId}
        voiceSupported={voiceSupported}
        onSelectDifficulty={(d) => engine.configurePreFlight({ difficulty: d })}
        onSelectTimeCompression={(tc: TimeCompression) =>
          engine.configurePreFlight({ timeCompression: tc })
        }
        onSelectInputMode={(m: InputMode) => engine.configurePreFlight({ inputMode: m })}
        onSelectAltitudeMode={(a: AltitudeMode) =>
          engine.configurePreFlight({ altitudeMode: a })
        }
        onSelectRoute={(id) => {
          setSelectedRouteId(id);
          if (id !== 'random') {
            engine.configurePreFlight({ route: getRouteById(id) });
          }
        }}
        onLaunch={() => handleLaunch()}
      />
    );
  }

  if (snap.phase === 'debrief' && snap.debrief) {
    return (
      <DebriefScreen
        report={snap.debrief}
        onRetry={handleRetrySame}
        onEscalate={handleEscalate}
        onReturnBriefing={() => engine.returnToPreFlight()}
      />
    );
  }

  // Live Three-Zone Cockpit (strict viewport lock — no scrolling required at 1280×800 / 1440×900)
  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0E11]">
      <TopBar
        routeName={snap.route.name}
        callsign={snap.route.callsign}
        legNumber={snap.legNumber}
        difficulty={snap.difficulty}
        timeCompression={snap.timeCompression}
        inputMode={snap.inputMode}
        altitudeMode={snap.altitudeMode}
        muted={snap.muted}
        paused={snap.paused}
        voiceListening={snap.voiceListening}
        onToggleTimeCompression={() =>
          engine.setTimeCompression(snap.timeCompression === 1 ? 1.5 : 1)
        }
        onToggleInputMode={() =>
          engine.setInputMode(snap.inputMode === 'silent' ? 'voice' : 'silent')
        }
        onToggleAltitudeMode={() =>
          engine.setAltitudeMode(snap.altitudeMode === 'visual' ? 'radalt' : 'visual')
        }
        onToggleMute={() => {
          const next = !snap.muted;
          audioRef.current?.setMuted(next);
          engine.setMuted(next);
        }}
        onTogglePause={() => engine.togglePause()}
        onEndDebrief={() => engine.abortToDebrief()}
      />

      {/* Zone 1: Live Windscreen */}
      <div className="flex-1 min-h-0 relative">
        <Windscreen
          engine={engine}
          snapshot={snap}
          onAcknowledgeHazard={(id) => engine.acknowledgeHazard(id)}
        />
      </div>

      {/* Zone 2: HAAL Primary Scan Strip */}
      <HAALStrip
        snapshot={snap}
        onAdjustHeading={(d) => engine.adjustHeading(d)}
        onAdjustAltitude={(d) => engine.adjustAltitude(d)}
        onAdjustThrottle={(d) => engine.adjustThrottle(d)}
        onAckHaalScan={() => engine.acknowledgeHaalScan()}
      />

      {/* Zone 3A: Workflow Action Bar & Sub-Gates */}
      <WorkflowDeck
        snapshot={snap}
        onTriggerHack={() => engine.triggerHack()}
        onTriggerHaa={() => engine.triggerHaaCheck()}
        onAdvanceFiveT={(item) => engine.advanceFiveT(item)}
        onAckHaal={() => engine.acknowledgeHaalScan()}
        onCompleteGs={(mode) => engine.completeGsCheck(mode)}
        onCompleteOps={(mode) => engine.completeOpsCheck(mode)}
        onAdvanceTp={(item) => engine.advanceTpBrief(item)}
        onAdvanceNextLeg={(item: keyof NextLegSubItems | undefined) =>
          engine.advanceNextLegPrep(item)
        }
        onRespondRadio={(action) => engine.respondRadio(action)}
        onToggleDrawer={(tab: DrawerTab) => engine.setDrawerTab(tab)}
      />

      {/* Zone 3B: Collapsible Heads-Down Drawer */}
      <HeadsDownDrawer
        snapshot={snap}
        onClose={() => engine.setDrawerTab(null)}
        onCheckGauge={(k) => engine.checkSystemsGauge(k)}
        onCompleteOps={(mode) => engine.completeOpsCheck(mode)}
      />
    </div>
  );
}
