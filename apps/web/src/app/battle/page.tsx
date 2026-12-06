'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  getUserRank,
  getRankByPoints,
  getCurrentUser,
  getShuffledBattleQuestions,
  getQuizQuestionsByIds,
  QuizQuestion,
  calculateBattlePoints,
  addPointsToCurrentUser,
  applyPlacementResult,
  playClickSound,
  playCorrectSound,
  playWrongSound,
  playBattleAttackHitSound,
  playBattleDefendSuccessSound,
  playBattleDefendFailSound,
  UserProfile,
  RankTier,
  RANK_TIERS,
  UNRANKED_TIER,
  joinRealtimeMatchmaking,
  getRealRegisteredStudentOpponent,
  leaveBattleRoom,
  submitRealtimeRoundAction,
  broadcastBattleTimeoutWinner,
  getActiveBattleRooms,
  RealtimeBattleRoom,
  BattleRoomPlayer,
  RoundActionPayload,
  getUiText,
} from '@dahamkke/shared';
import { SidebarNav } from '../components/SidebarNav';
import { RankSVGIcon } from '../components/RankSVGIcon';
import { RankResultOverlay } from '../components/RankResultOverlay';

const MAX_HP = 100;
const MATCH_DURATION_SECONDS = 90; // 1:30
const NORMAL_DAMAGE = 15;
const CRIT_DAMAGE = 30;
const CRIT_CHANCE = 0.2;

type WinnerSide = 'user' | 'opponent';
type WinReason = 'ko' | 'hp' | 'random_tie';
type RoundPhase = 'solving' | 'choosing' | 'waiting_opponent' | 'resolving';

interface RoundClashSummary {
  round: number;
  userAction: RoundActionPayload;
  oppAction: RoundActionPayload;
  userDamageTaken: number;
  oppDamageTaken: number;
  userBlocked: boolean;
  oppBlocked: boolean;
  headline: string;
}

export default function BattleHubPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<UserProfile>(getCurrentUser());
  const [currentRank, setCurrentRank] = useState(getUserRank(getCurrentUser()));

  // Battle State: 'selection' | 'arena' | 'result'
  const [battleState, setBattleState] = useState<'selection' | 'arena' | 'result'>('selection');
  const [isRankedMode, setIsRankedMode] = useState<boolean>(true);
  const [battlePrevRank, setBattlePrevRank] = useState<RankTier>(UNRANKED_TIER);
  const [isBattlePlacement, setIsBattlePlacement] = useState<boolean>(false);

  // Matchmaking & Room State
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [dotCount, setDotCount] = useState<number>(1);
  const [activeRoom, setActiveRoom] = useState<RealtimeBattleRoom | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Matched Opponent
  const [opponent, setOpponent] = useState<BattleRoomPlayer>({
    id: 'user_fallback',
    name: '이수아',
    email: 'sua@dahamkke.kr',
    points: 350,
    rankName: '브론즈 2',
    tierGroup: 'bronze',
    subTier: '2',
    avatarEmoji: '👧',
  });

  // Simultaneous Round HP Battle State
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState<number>(0);
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [matchTimeLeft, setMatchTimeLeft] = useState<number>(MATCH_DURATION_SECONDS);
  const [userHp, setUserHp] = useState<number>(MAX_HP);
  const [oppHp, setOppHp] = useState<number>(MAX_HP);
  const [roundPhase, setRoundPhase] = useState<RoundPhase>('solving');

  // Per-Round Choice & Readiness
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [shortAnswerInput, setShortAnswerInput] = useState<string>('');
  const [userLockedAction, setUserLockedAction] = useState<RoundActionPayload | null>(null);
  const [oppReady, setOppReady] = useState<boolean>(false);
  const [wrongAnswerReveal, setWrongAnswerReveal] = useState<string>('');
  const [clashSummary, setClashSummary] = useState<RoundClashSummary | null>(null);
  const [userHitEffect, setUserHitEffect] = useState<{ label: string; isCrit: boolean; isBlocked?: boolean; key: number } | null>(null);
  const [oppHitEffect, setOppHitEffect] = useState<{ label: string; isCrit: boolean; isBlocked?: boolean; key: number } | null>(null);

  // Cumulative Match Stats
  const [userCorrectCount, setUserCorrectCount] = useState<number>(0);
  const [userCritCount, setUserCritCount] = useState<number>(0);
  const [userBlockCount, setUserBlockCount] = useState<number>(0);

  // Battle Result State
  const [matchWinner, setMatchWinner] = useState<WinnerSide>('user');
  const [winReason, setWinReason] = useState<WinReason>('ko');
  const [pointsChange, setPointsChange] = useState<number>(0);
  const [updatedTotalPoints, setUpdatedTotalPoints] = useState<number>(currentUser?.points || 0);
  const [resultRank, setResultRank] = useState<RankTier>(currentRank);

  // Refs to prevent stale closures & double-resolution
  const isFinishedRef = useRef<boolean>(false);
  const userHpRef = useRef<number>(MAX_HP);
  const oppHpRef = useRef<number>(MAX_HP);
  const userCorrectRef = useRef<number>(0);
  const isRankedRef = useRef<boolean>(true);
  const opponentRef = useRef<BattleRoomPlayer>(opponent);
  const currentUserRef = useRef<UserProfile>(currentUser);
  const activeRoomRef = useRef<RealtimeBattleRoom | null>(null);
  const questionsRef = useRef<QuizQuestion[]>([]);
  const roundNumberRef = useRef<number>(1);
  const userActionRef = useRef<RoundActionPayload | null>(null);
  const oppActionRef = useRef<RoundActionPayload | null>(null);
  const roundResolvedRef = useRef<boolean>(false);
  const resolveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiThinkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { opponentRef.current = opponent; }, [opponent]);
  useEffect(() => { currentUserRef.current = currentUser; }, [currentUser]);
  useEffect(() => { activeRoomRef.current = activeRoom; }, [activeRoom]);
  useEffect(() => { isRankedRef.current = isRankedMode; }, [isRankedMode]);

  const clearBattleTimers = useCallback(() => {
    if (resolveTimeoutRef.current) {
      clearTimeout(resolveTimeoutRef.current);
      resolveTimeoutRef.current = null;
    }
    if (aiThinkTimeoutRef.current) {
      clearTimeout(aiThinkTimeoutRef.current);
      aiThinkTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearBattleTimers();
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [clearBattleTimers]);

  // Session & User Updates
  useEffect(() => {
    const savedSession = localStorage.getItem('dahamkke_current_user');
    if (!savedSession) {
      router.push('/login');
      return;
    }
    const cur = getCurrentUser();
    setCurrentUser(cur);
    const r = getUserRank(cur);
    setCurrentRank(r);
    currentUserRef.current = cur;

    const handleUserUpdate = (e: any) => {
      if (e.detail) {
        setCurrentUser(e.detail);
        setCurrentRank(getUserRank(e.detail));
      }
    };
    window.addEventListener('dahamkke_user_updated', handleUserUpdate);
    return () => window.removeEventListener('dahamkke_user_updated', handleUserUpdate);
  }, [router]);

  // Finish Battle & Calculate Rank Points
  const finishBattle = useCallback((winner: WinnerSide, reason: WinReason) => {
    if (isFinishedRef.current) return;
    isFinishedRef.current = true;
    clearBattleTimers();

    const curUser = getCurrentUser();
    const curRank = getUserRank(curUser);
    const ranked = isRankedRef.current;
    const isUnranked = !curUser?.isPlacementCompleted;

    setMatchWinner(winner);
    setWinReason(reason);
    setBattlePrevRank(curRank);
    setIsBattlePlacement(isUnranked && ranked);

    const finalUserHp = userHpRef.current;
    const finalOppHp = oppHpRef.current;

    if (isUnranked && ranked) {
      const correctCount = userCorrectRef.current;
      const equivalentCount = winner === 'user'
        ? Math.min(10, Math.max(5, correctCount + 3))
        : Math.min(4, Math.max(1, correctCount + 1));

      const { updatedUser, startingPoints } = applyPlacementResult(equivalentCount);
      const nextRank = getUserRank(updatedUser);
      setCurrentUser(updatedUser);
      setCurrentRank(nextRank);
      setResultRank(nextRank);
      setPointsChange(startingPoints);
      setUpdatedTotalPoints(startingPoints);
    } else if (ranked) {
      const delta = calculateBattlePoints(
        finalUserHp,
        finalOppHp,
        true,
        curUser?.points || 0,
        opponentRef.current.points || 0,
        winner
      );
      setPointsChange(delta);

      if (delta !== 0) {
        const { updatedUser, newRank } = addPointsToCurrentUser(delta);
        setCurrentUser(updatedUser);
        setCurrentRank(newRank);
        setResultRank(newRank);
        setUpdatedTotalPoints(updatedUser.points);
      } else {
        setResultRank(curRank);
        setUpdatedTotalPoints(curUser?.points || 0);
      }
    } else {
      setPointsChange(0);
      setResultRank(curRank);
      setUpdatedTotalPoints(curUser?.points || 0);
    }

    setBattleState('result');
  }, [clearBattleTimers]);

  // Resolve Simultaneous Clash once BOTH Player & Opponent completed Solving + Choosing
  const resolveSimultaneousRound = useCallback(
    (
      uAct: RoundActionPayload,
      oAct: RoundActionPayload,
      forcedNextQuestionIdx?: number,
      forcedTieWinner?: WinnerSide | null
    ) => {
      if (isFinishedRef.current || roundResolvedRef.current) return;
      roundResolvedRef.current = true;
      setRoundPhase('resolving');

      const userBlocked = oAct.action === 'attack' && uAct.action === 'defend';
      const oppBlocked = uAct.action === 'attack' && oAct.action === 'defend';

      const userDamageTaken = oAct.action === 'attack' && !userBlocked ? oAct.damage : 0;
      const oppDamageTaken = uAct.action === 'attack' && !oppBlocked ? uAct.damage : 0;

      const nextUserHp = Math.max(0, userHpRef.current - userDamageTaken);
      const nextOppHp = Math.max(0, oppHpRef.current - oppDamageTaken);
      userHpRef.current = nextUserHp;
      oppHpRef.current = nextOppHp;
      setUserHp(nextUserHp);
      setOppHp(nextOppHp);

      if (userBlocked) {
        setUserBlockCount((prev) => prev + 1);
      }
      if (oppDamageTaken > 0 && uAct.isCrit) {
        setUserCritCount((prev) => prev + 1);
      }

      const nowKey = Date.now();
      if (userBlocked) {
        setUserHitEffect({ label: '🛡️ 방어 성공!', isCrit: false, isBlocked: true, key: nowKey });
      } else if (userDamageTaken > 0) {
        setUserHitEffect({
          label: oAct.isCrit ? `💥 치명타 -${userDamageTaken}` : `-${userDamageTaken}`,
          isCrit: oAct.isCrit,
          key: nowKey,
        });
      }

      if (oppBlocked) {
        setOppHitEffect({ label: '🛡️ 방어됨!', isCrit: false, isBlocked: true, key: nowKey + 1 });
      } else if (oppDamageTaken > 0) {
        setOppHitEffect({
          label: uAct.isCrit ? `💥 치명타 -${oppDamageTaken}` : `-${oppDamageTaken}`,
          isCrit: uAct.isCrit,
          key: nowKey + 1,
        });
      }

      // Battle Clash Sound Feedback:
      // 1) 공격 성공 -> 1번 효과음 (battle_attack_hit.mp3)
      // 2) 방어 성공 -> 2번 효과음 (battle_defend_success.mp3)
      // 3) 방어 실패 -> 3번 효과음 (battle_defend_fail.mp3)
      if (uAct.action === 'attack' && oppDamageTaken > 0) {
        playBattleAttackHitSound();
      } else if (uAct.action === 'defend' && userBlocked) {
        playBattleDefendSuccessSound();
      } else if (uAct.action === 'defend' && !userBlocked) {
        playBattleDefendFailSound();
      } else if (userDamageTaken > 0 || oppBlocked) {
        playWrongSound();
      }

      // Build clear clash headline
      let headline = '';
      if (uAct.action === 'attack' && oAct.action === 'attack') {
        headline = `⚔️ 쌍방 공격 교환! 내 공격 -${oppDamageTaken}${uAct.isCrit ? '(치명타!)' : ''} / 피격 -${userDamageTaken}${oAct.isCrit ? '(치명타!)' : ''}`;
      } else if (oppBlocked) {
        headline = `🛡️ 상대가 [방어]를 선택해 내 공격(${uAct.damage})이 무효화되었습니다!`;
      } else if (userBlocked) {
        headline = `🛡️ 완벽한 방어!! 상대의 공격(${oAct.damage})을 완전히 막아냈습니다!`;
      } else if (uAct.action === 'defend' && oAct.action === 'defend') {
        headline = '🛡️ 양쪽 모두 방어를 선택해 데미지가 없습니다! (방어 소멸)';
      } else if (oppDamageTaken > 0) {
        headline = uAct.isCrit
          ? `💥 치명타 명중!! 상대에게 -${oppDamageTaken} 데미지!`
          : `⚔️ 공격 명중! 상대에게 -${oppDamageTaken} 데미지!`;
      } else if (userDamageTaken > 0) {
        headline = oAct.isCrit
          ? `💥 상대의 치명타!! -${userDamageTaken} 데미지를 입었습니다!`
          : `💢 피격! 상대의 공격으로 -${userDamageTaken} 데미지!`;
      } else if (uAct.action === 'defend' && oAct.action === 'miss') {
        headline = '🛡️ 내 방어 · 상대 오답 → 0 데미지 (방어 소멸)';
      } else if (uAct.action === 'miss' && oAct.action === 'defend') {
        headline = '💨 내 오답 · 상대 방어 → 0 데미지 (상대 방어 소멸)';
      } else {
        headline = '💨 양쪽 모두 오답! (0 데미지)';
      }

      setClashSummary({
        round: roundNumberRef.current,
        userAction: uAct,
        oppAction: oAct,
        userDamageTaken,
        oppDamageTaken,
        userBlocked,
        oppBlocked,
        headline,
      });

      // Check KO conditions
      if (nextOppHp <= 0 || nextUserHp <= 0) {
        resolveTimeoutRef.current = setTimeout(() => {
          if (nextOppHp <= 0 && nextUserHp > 0) {
            finishBattle('user', 'ko');
          } else if (nextUserHp <= 0 && nextOppHp > 0) {
            finishBattle('opponent', 'ko');
          } else {
            const tieWinner: WinnerSide = forcedTieWinner || (Math.random() < 0.5 ? 'user' : 'opponent');
            finishBattle(tieWinner, 'random_tie');
          }
        }, 1250);
        return;
      }

      // Advance to next simultaneous round
      resolveTimeoutRef.current = setTimeout(() => {
        if (isFinishedRef.current) return;
        roundNumberRef.current += 1;
        setRoundNumber(roundNumberRef.current);
        setQuestionIndex((prev) =>
          forcedNextQuestionIdx !== undefined
            ? forcedNextQuestionIdx
            : (prev + 1) % Math.max(1, questionsRef.current.length)
        );
        userActionRef.current = null;
        oppActionRef.current = null;
        roundResolvedRef.current = false;
        setUserLockedAction(null);
        setOppReady(false);
        setSelectedOption(null);
        setShortAnswerInput('');
        setWrongAnswerReveal('');
        setClashSummary(null);
        setRoundPhase('solving');
      }, 1700);
    },
    [finishBattle]
  );

  // Initialize and Launch Battle Arena
  const startBattle = useCallback((opp: BattleRoomPlayer, isRanked: boolean, roomData?: RealtimeBattleRoom | null) => {
    clearBattleTimers();
    isFinishedRef.current = false;

    const targetRoom = roomData !== undefined ? roomData : activeRoomRef.current;
    let qList: QuizQuestion[] = [];
    if (targetRoom && targetRoom.questionIds && targetRoom.questionIds.length > 0) {
      qList = getQuizQuestionsByIds(targetRoom.questionIds);
    }
    if (qList.length === 0) {
      qList = getShuffledBattleQuestions();
    }

    questionsRef.current = qList;
    setQuestions(qList);
    setQuestionIndex(0);
    roundNumberRef.current = 1;
    setRoundNumber(1);
    setIsRankedMode(isRanked);
    isRankedRef.current = isRanked;
    setOpponent(opp);
    opponentRef.current = opp;

    userHpRef.current = MAX_HP;
    oppHpRef.current = MAX_HP;
    userCorrectRef.current = 0;
    userActionRef.current = null;
    oppActionRef.current = null;
    roundResolvedRef.current = false;

    setUserHp(MAX_HP);
    setOppHp(MAX_HP);
    setMatchTimeLeft(MATCH_DURATION_SECONDS);
    setUserCorrectCount(0);
    setUserCritCount(0);
    setUserBlockCount(0);
    setUserLockedAction(null);
    setOppReady(false);
    setSelectedOption(null);
    setShortAnswerInput('');
    setWrongAnswerReveal('');
    setClashSummary(null);
    setUserHitEffect(null);
    setOppHitEffect(null);
    setRoundPhase('solving');
    setBattleState('arena');
  }, [clearBattleTimers]);

  // Listen to Real-Time 1v1 Battle Broadcast Events across Browser Tabs
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;

    const bc = new BroadcastChannel('dahamkke_realtime_1v1_channel_v3');

    bc.onmessage = (event) => {
      const data = event.data;
      if (!data) return;

      const cur = getCurrentUser();

      if (data.type === 'MATCH_FOUND' && data.room) {
        const r: RealtimeBattleRoom = data.room;
        if (r.player1.id === cur.id && r.player2) {
          if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
          setActiveRoom(r);
          activeRoomRef.current = r;
          setIsSearching(false);
          startBattle(r.player2, r.isRanked, r);
        } else if (r.player2 && r.player2.id === cur.id) {
          if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
          setActiveRoom(r);
          activeRoomRef.current = r;
          setIsSearching(false);
          startBattle(r.player1, r.isRanked, r);
        }
      }

      if (
        data.type === 'ROUND_PLAYER_READY' &&
        activeRoomRef.current &&
        data.roomId === activeRoomRef.current.roomId &&
        data.playerId !== cur.id &&
        !isFinishedRef.current
      ) {
        setOppReady(true);
      }

      if (
        data.type === 'ROUND_RESOLVED' &&
        activeRoomRef.current &&
        data.roomId === activeRoomRef.current.roomId &&
        !isFinishedRef.current
      ) {
        const isP1 = activeRoomRef.current.player1.id === cur.id;
        const myAct: RoundActionPayload = isP1 ? data.p1Action : data.p2Action;
        const enemyAct: RoundActionPayload = isP1 ? data.p2Action : data.p1Action;
        const tieWinner: WinnerSide | null = data.tieKoWinnerId
          ? data.tieKoWinnerId === cur.id
            ? 'user'
            : 'opponent'
          : null;

        setOppReady(true);
        resolveSimultaneousRound(myAct, enemyAct, data.room?.currentQuestionIndex, tieWinner);
      }

      if (
        data.type === 'MATCH_TIMEOUT_WINNER' &&
        activeRoomRef.current &&
        data.roomId === activeRoomRef.current.roomId &&
        !isFinishedRef.current
      ) {
        const didIWin = data.winnerId === cur.id;
        finishBattle(didIWin ? 'user' : 'opponent', data.wasRandomTiebreak ? 'random_tie' : 'hp');
      }
    };

    return () => bc.close();
  }, [startBattle, finishBattle, resolveSimultaneousRound]);

  // Matchmaking Dot Cycle Animation
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isSearching) {
      interval = setInterval(() => {
        setDotCount((prev) => (prev % 3) + 1);
      }, 500);
    } else {
      setDotCount(1);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isSearching]);

  // Global 1:30 (90s) Match Timer
  useEffect(() => {
    if (battleState !== 'arena') return;

    const timer = setInterval(() => {
      if (isFinishedRef.current) return;
      setMatchTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          const myHp = userHpRef.current;
          const enemyHp = oppHpRef.current;
          const isP2P = Boolean(activeRoomRef.current?.player2);
          const isHost = activeRoomRef.current?.player1.id === currentUserRef.current?.id;

          if (myHp > enemyHp) {
            if (isP2P && isHost && activeRoomRef.current) {
              broadcastBattleTimeoutWinner(activeRoomRef.current.roomId, currentUserRef.current.id, false);
            }
            finishBattle('user', 'hp');
          } else if (myHp < enemyHp) {
            if (isP2P && isHost && activeRoomRef.current) {
              broadcastBattleTimeoutWinner(activeRoomRef.current.roomId, opponentRef.current.id, false);
            }
            finishBattle('opponent', 'hp');
          } else {
            if (!isP2P || isHost) {
              const randomWinner: WinnerSide = Math.random() < 0.5 ? 'user' : 'opponent';
              if (isP2P && activeRoomRef.current) {
                broadcastBattleTimeoutWinner(
                  activeRoomRef.current.roomId,
                  randomWinner === 'user' ? currentUserRef.current.id : opponentRef.current.id,
                  true
                );
              }
              finishBattle(randomWinner, 'random_tie');
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [battleState, finishBattle]);

  // Solo AI Opponent Simultaneous Solving & Action Choice per Round
  useEffect(() => {
    const isP2P = Boolean(activeRoom?.player2);
    if (battleState !== 'arena' || isP2P || isFinishedRef.current) return;
    if (roundPhase === 'resolving') return;
    if (oppActionRef.current !== null) return;

    // AI solves & picks an action in 2.4s ~ 4.4s (never proceeds until player ALSO finishes!)
    const thinkMs = Math.floor(Math.random() * 2000) + 2400;
    aiThinkTimeoutRef.current = setTimeout(() => {
      if (isFinishedRef.current || roundResolvedRef.current) return;

      const isCorrect = Math.random() < 0.7;
      let aiPayload: RoundActionPayload;
      if (isCorrect) {
        const defendProb = oppHpRef.current <= 30 ? 0.38 : 0.28;
        if (Math.random() < defendProb) {
          aiPayload = { action: 'defend', isCrit: false, damage: 0 };
        } else {
          const isCrit = Math.random() < CRIT_CHANCE;
          aiPayload = { action: 'attack', isCrit, damage: isCrit ? CRIT_DAMAGE : NORMAL_DAMAGE };
        }
      } else {
        aiPayload = { action: 'miss', isCrit: false, damage: 0 };
      }

      oppActionRef.current = aiPayload;
      setOppReady(true);

      // ONLY proceed if user has ALSO finished solving + choosing!
      if (userActionRef.current !== null) {
        resolveSimultaneousRound(userActionRef.current, aiPayload);
      }
    }, thinkMs);

    return () => {
      if (aiThinkTimeoutRef.current) {
        clearTimeout(aiThinkTimeoutRef.current);
        aiThinkTimeoutRef.current = null;
      }
    };
  }, [battleState, roundNumber, roundPhase, activeRoom, resolveSimultaneousRound]);

  // Start Matchmaking
  const handleStartMatchmaking = (isRanked: boolean) => {
    playClickSound();
    setIsRankedMode(isRanked);
    isRankedRef.current = isRanked;
    setIsSearching(true);

    const cur = getCurrentUser();
    const { room } = joinRealtimeMatchmaking(cur, isRanked);
    setActiveRoom(room);
    activeRoomRef.current = room;

    searchTimerRef.current = setTimeout(() => {
      const latestRooms = getActiveBattleRooms();
      const currentRoomState = latestRooms.find((r) => r.roomId === room.roomId);

      if (currentRoomState && currentRoomState.player2) {
        const opp = currentRoomState.player1.id === cur.id ? currentRoomState.player2 : currentRoomState.player1;
        setActiveRoom(currentRoomState);
        activeRoomRef.current = currentRoomState;
        setIsSearching(false);
        startBattle(opp, isRanked, currentRoomState);
      } else {
        const realStudentOpponent = getRealRegisteredStudentOpponent(cur);
        setIsSearching(false);
        startBattle(realStudentOpponent, isRanked, room);
      }
    }, 2000);
  };

  const handleCancelMatchmaking = () => {
    playClickSound();
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (activeRoom) {
      leaveBattleRoom(activeRoom.roomId, currentUser?.id || '');
      setActiveRoom(null);
      activeRoomRef.current = null;
    }
    setIsSearching(false);
  };

  // Lock in Player's Round Action (attack / defend / miss) -> Resolve ONLY when opponent is ALSO ready!
  const commitPlayerRoundAction = (payload: RoundActionPayload) => {
    if (isFinishedRef.current || userActionRef.current !== null) return;

    userActionRef.current = payload;
    setUserLockedAction(payload);

    const isP2P = Boolean(activeRoomRef.current?.player2);
    if (isP2P && activeRoomRef.current) {
      setRoundPhase('waiting_opponent');
      submitRealtimeRoundAction(activeRoomRef.current.roomId, currentUserRef.current?.id || '', payload);
      return;
    }

    // Solo AI Mode: wait if opponent hasn't finished yet; resolve immediately if opponent is already ready!
    if (oppActionRef.current !== null) {
      resolveSimultaneousRound(payload, oppActionRef.current);
    } else {
      setRoundPhase('waiting_opponent');
    }
  };

  // Step 1: Player submits answer to the round's question
  const handlePlayerAnswerSubmit = (optionIndex: number | null) => {
    if (battleState !== 'arena' || roundPhase !== 'solving' || isFinishedRef.current) return;

    const currentQ = questions[questionIndex];
    if (!currentQ) return;
    if (currentQ.type === 'short-answer' && !shortAnswerInput.trim()) return;

    let correct = false;
    if (currentQ.type === 'short-answer') {
      const normInput = shortAnswerInput.trim().toLowerCase().replace(/\s+/g, '');
      correct = !!currentQ.acceptableAnswers?.some(
        (ans) => ans.trim().toLowerCase().replace(/\s+/g, '') === normInput
      );
    } else {
      correct = optionIndex === currentQ.answerIndex;
    }

    if (correct) {
      playCorrectSound();
      userCorrectRef.current += 1;
      setUserCorrectCount((prev) => prev + 1);
      setRoundPhase('choosing');
    } else {
      playWrongSound();
      const answerLabel =
        currentQ.type === 'short-answer'
          ? currentQ.acceptableAnswers?.[0] || ''
          : currentQ.options[currentQ.answerIndex] || '';
      setWrongAnswerReveal(answerLabel);
      commitPlayerRoundAction({ action: 'miss', isCrit: false, damage: 0 });
    }
  };

  // Step 2 (After Correct Answer): Choose Attack (15 / 20% Crit 30) or Defend
  const handleChooseAction = (choice: 'attack' | 'defend') => {
    if (roundPhase !== 'choosing' || isFinishedRef.current) return;
    playClickSound();

    if (choice === 'attack') {
      const isCrit = Math.random() < CRIT_CHANCE;
      commitPlayerRoundAction({
        action: 'attack',
        isCrit,
        damage: isCrit ? CRIT_DAMAGE : NORMAL_DAMAGE,
      });
    } else {
      commitPlayerRoundAction({ action: 'defend', isCrit: false, damage: 0 });
    }
  };

  const getDots = () => '.'.repeat(dotCount);
  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const getHpBarColor = (hp: number) => {
    if (hp > 50) return 'linear-gradient(90deg, #22C55E, #10B981)';
    if (hp > 20) return 'linear-gradient(90deg, #F59E0B, #FBBF24)';
    return 'linear-gradient(90deg, #EF4444, #DC2626)';
  };

  const formatActionLabel = (act: RoundActionPayload) => {
    if (act.action === 'attack') {
      return act.isCrit ? `💥 치명타 공격 (${act.damage})` : `⚔️ 공격 (${act.damage})`;
    }
    if (act.action === 'defend') return '🛡️ 방어';
    return '💨 오답 (행동 불가)';
  };

  const t = getUiText(currentUser);
  const currentQ = questions[questionIndex];
  const opponentRank = RANK_TIERS.find((r) => r.name === opponent.rankName) || getRankByPoints(opponent.points || 0);

  const winReasonLabel =
    winReason === 'ko'
      ? matchWinner === 'user'
        ? '💥 1:30 내 상대 KO 승리!'
        : '💀 체력 0 KO 패배'
      : winReason === 'hp'
      ? matchWinner === 'user'
        ? '⏱️ 시간 종료 · 체력 우세 판정승!'
        : '⏱️ 시간 종료 · 체력 열세 판정패'
      : matchWinner === 'user'
      ? '🎲 체력 동점 · 랜덤 판정 승리!'
      : '🎲 체력 동점 · 랜덤 판정 패배';

  return (
    <div className="battle-container" style={{ minHeight: '100vh', display: 'flex', backgroundColor: 'var(--bg-main)' }}>
      <SidebarNav />

      <main className="main-content" style={{ flex: 1, padding: '24px 32px', display: 'flex', flexDirection: 'column', height: '100vh', overflowY: 'auto' }}>

        {/* Header Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <button
              onClick={() => {
                playClickSound();
                clearBattleTimers();
                router.push('/');
              }}
              style={{
                backgroundColor: 'var(--card-bg)',
                border: '1.5px solid var(--border-color)',
                borderRadius: '14px',
                padding: '10px 18px',
                fontSize: '15px',
                fontWeight: '800',
                color: 'var(--text-main)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              ⬅️ {t.backHome}
            </button>
            <h1 style={{ fontSize: '26px', fontWeight: '900', color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
              ⚔️ {t.battleTitle}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', backgroundColor: 'var(--card-bg)', border: '1.5px solid var(--border-color)', padding: '8px 16px', borderRadius: '16px' }}>
            <RankSVGIcon tierGroup={currentRank.tierGroup as any} subTier={currentRank.subTier || '1'} size={32} />
            <div>
              <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--text-main)' }}>{currentUser?.name}</div>
              <div style={{ fontSize: '12px', fontWeight: '700', color: currentRank.color }}>
                {currentRank.tierGroup === 'unranked' ? t.unrankedBadge : `${currentRank.name} [${currentUser?.points ?? 0} pt]`}
              </div>
            </div>
          </div>
        </div>

        {/* MODE SELECTION VIEW */}
        {battleState === 'selection' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', maxWidth: '1000px', margin: '0 auto', width: '100%' }}>
            {/* Battle Rules Strip */}
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', marginBottom: '26px' }}>
              {[
                '❤️ 체력 100',
                '🤝 동시 풀이 & 선택 후 진행',
                '⚔️ 공격 15딜 (20% 치명타 30딜)',
                '🛡️ 방어 시 상대 공격 무효화',
                '⏱️ 제한시간 1:30',
                '🏆 KO / 체력 우세 / 동점 랜덤 승리',
              ].map((rule) => (
                <span
                  key={rule}
                  style={{
                    backgroundColor: 'var(--card-bg)',
                    border: '1.5px solid var(--border-color)',
                    padding: '6px 14px',
                    borderRadius: '9999px',
                    fontSize: '13px',
                    fontWeight: '800',
                    color: 'var(--text-main)',
                    backdropFilter: 'blur(10px)',
                  }}
                >
                  {rule}
                </span>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '28px', width: '100%' }}>

              {/* CARD 1: 일반전 */}
              <div
                style={{
                  backgroundColor: 'var(--card-bg)',
                  borderRadius: '28px',
                  border: '2px solid var(--border-color)',
                  padding: '36px 28px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  boxShadow: 'var(--shadow-soft)',
                  transition: 'transform 0.2s ease',
                  position: 'relative',
                  overflow: 'hidden',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-4px)')}
                onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
              >
                <div style={{ position: 'absolute', top: '16px', right: '16px', backgroundColor: '#E0F2FE', color: '#0284C7', fontSize: '12px', fontWeight: '800', padding: '4px 12px', borderRadius: '12px' }}>
                  점수 변동 없음
                </div>

                <div style={{ position: 'relative', width: '132px', height: '132px', borderRadius: '50%', marginBottom: '22px', overflow: 'hidden', border: '4px solid #FCA5A5', boxShadow: '0 8px 16px rgba(239, 68, 68, 0.2)' }}>
                  <div style={{ position: 'absolute', top: 0, left: 0, width: '60%', height: '100%', backgroundColor: '#3B82F6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontSize: '40px' }}>{currentUser?.avatarEmoji || '👦'}</span>
                  </div>
                  <div style={{ position: 'absolute', top: 0, right: 0, width: '60%', height: '100%', backgroundColor: '#EF4444', clipPath: 'polygon(40% 0, 100% 0, 100% 100%, 0 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ fontSize: '40px', marginLeft: '14px' }}>👧</span>
                  </div>
                  <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%) rotate(-12deg)', backgroundColor: '#FFFFFF', border: '3px solid #DC2626', color: '#DC2626', fontSize: '18px', fontWeight: '900', padding: '4px 10px', borderRadius: '8px', boxShadow: '0 4px 8px rgba(0,0,0,0.2)' }}>
                    VS
                  </div>
                </div>

                <h2 style={{ fontSize: '30px', fontWeight: '900', color: 'var(--text-main)', margin: '0 0 12px 0' }}>{t.casualMatch}</h2>
                <p style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-muted)', textAlign: 'center', margin: '0 0 28px 0', minHeight: '42px', lineHeight: '1.5' }}>
                  랭크 점수 부담 없이 1분 30초 동시 공방전을<br />연습할 수 있는 자유 대전입니다.
                </p>

                <button
                  onClick={() => handleStartMatchmaking(false)}
                  style={{
                    width: '100%',
                    padding: '16px 24px',
                    backgroundColor: '#3B82F6',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '18px',
                    fontSize: '20px',
                    fontWeight: '900',
                    cursor: 'pointer',
                    boxShadow: '0 8px 16px rgba(59, 130, 246, 0.3)',
                  }}
                >
                  🎮 {t.startCasual}
                </button>
              </div>

              {/* CARD 2: 랭크전 */}
              <div
                style={{
                  backgroundColor: 'var(--card-bg)',
                  borderRadius: '28px',
                  border: '2px solid #F59E0B',
                  padding: '36px 28px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  boxShadow: '0 12px 28px rgba(245, 158, 11, 0.15)',
                  transition: 'transform 0.2s ease',
                  position: 'relative',
                  overflow: 'hidden',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-4px)')}
                onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
              >
                <div style={{ position: 'absolute', top: '16px', right: '16px', backgroundColor: '#FEF3C7', color: '#D97706', fontSize: '12px', fontWeight: '800', padding: '4px 12px', borderRadius: '12px' }}>
                  {currentRank.tierGroup === 'unranked' ? '🎯 첫 배치 대결' : '랭크 반영 (-50pt ~ +50pt)'}
                </div>

                <div style={{ width: '132px', height: '132px', borderRadius: '50%', backgroundColor: currentRank.bgColor, border: `4px solid ${currentRank.color}`, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '22px', boxShadow: `0 8px 16px ${currentRank.color}40` }}>
                  <RankSVGIcon tierGroup={currentRank.tierGroup as any} subTier={currentRank.subTier || '1'} size={80} />
                </div>

                <h2 style={{ fontSize: '30px', fontWeight: '900', color: 'var(--text-main)', margin: '0 0 8px 0' }}>{t.rankedMatch}</h2>
                <div style={{ fontSize: '15px', fontWeight: '800', color: currentRank.color, marginBottom: '12px' }}>
                  {currentRank.tierGroup === 'unranked'
                    ? '현재: 언랭크 (1회 대전으로 티어 배치)'
                    : `현재 랭크: ${currentRank.name} (${currentUser?.points ?? 0} pt)`}
                </div>
                <p style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-muted)', textAlign: 'center', margin: '0 0 28px 0', minHeight: '42px', lineHeight: '1.5' }}>
                  상대와 내가 모두 풀이 및 공격/방어 선택을 완료하면<br />동시에 결과가 반영됩니다! (제한시간 1:30)
                </p>

                <button
                  onClick={() => handleStartMatchmaking(true)}
                  style={{
                    width: '100%',
                    padding: '16px 24px',
                    backgroundColor: '#F59E0B',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '18px',
                    fontSize: '20px',
                    fontWeight: '900',
                    cursor: 'pointer',
                    boxShadow: '0 8px 16px rgba(245, 158, 11, 0.35)',
                  }}
                >
                  🏆 {t.startRanked}
                </button>
              </div>

            </div>
          </div>
        )}

        {/* MATCHMAKING BAR OVERLAY */}
        {isSearching && (
          <div
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(10px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: 'min(90vw, 440px)',
                padding: '14px 24px',
                backgroundColor: 'rgba(255, 255, 255, 0.92)',
                backdropFilter: 'blur(16px)',
                borderRadius: '9999px',
                border: '2px solid rgba(255, 255, 255, 0.8)',
                boxShadow: '0 24px 48px rgba(0, 0, 0, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
              }}
            >
              <div style={{ fontSize: '26px', display: 'flex', alignItems: 'center' }}>🔍</div>
              <div style={{ flex: 1, fontSize: '22px', fontWeight: '900', color: '#1E293B', textAlign: 'center', letterSpacing: '-0.5px' }}>
                검색 중{getDots()}
              </div>
              <button
                onClick={handleCancelMatchmaking}
                title="매칭 취소"
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '14px',
                  backgroundColor: '#EF4444',
                  border: 'none',
                  color: '#FFFFFF',
                  fontSize: '20px',
                  fontWeight: '900',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 12px rgba(239, 68, 68, 0.35)',
                }}
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* 1v1 SIMULTANEOUS ROUND BATTLE ARENA */}
        {battleState === 'arena' && currentQ && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', maxWidth: '940px', margin: '0 auto', width: '100%', gap: '18px' }}>

            {/* HP Bars & 1:30 Match Timer Header */}
            <div style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '20px 24px', boxShadow: 'var(--shadow-soft)', display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '20px' }}>

              {/* MY HP SIDE */}
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <div style={{ width: '50px', height: '50px', borderRadius: '50%', backgroundColor: '#3B82F6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', color: '#FFF', border: userLockedAction ? '3px solid #10B981' : '2px solid #2563EB', overflow: 'hidden' }}>
                      {currentUser?.avatarUrl ? (
                        <img src={currentUser.avatarUrl} alt="내 프로필" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        currentUser?.avatarEmoji || '👦'
                      )}
                    </div>
                    <div style={{ position: 'absolute', bottom: '-4px', right: '-6px' }}>
                      <RankSVGIcon tierGroup={currentRank.tierGroup as any} subTier={currentRank.subTier || '1'} size={22} />
                    </div>
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '16px', fontWeight: '900', color: 'var(--text-main)' }}>{currentUser?.name}</span>
                      <span style={{ fontSize: '11px', fontWeight: '900', backgroundColor: userLockedAction ? '#10B981' : 'rgba(59, 130, 246, 0.16)', color: userLockedAction ? '#FFF' : '#3B82F6', padding: '2px 8px', borderRadius: '8px' }}>
                        {userLockedAction ? '✅ 선택 완료' : roundPhase === 'choosing' ? '⚡ 행동 선택 중' : '📝 풀이 중'}
                      </span>
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: '900', color: userHp <= 20 ? '#EF4444' : '#3B82F6' }}>
                      HP {userHp} / {MAX_HP}
                    </div>
                  </div>
                </div>

                {/* My HP Track */}
                <div style={{ width: '100%', height: '18px', backgroundColor: 'rgba(15, 23, 42, 0.2)', borderRadius: '9999px', overflow: 'hidden', border: '1.5px solid var(--border-color)' }}>
                  <div
                    style={{
                      width: `${(userHp / MAX_HP) * 100}%`,
                      height: '100%',
                      background: getHpBarColor(userHp),
                      borderRadius: '9999px',
                      transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  />
                </div>

                {userHitEffect && (
                  <div
                    key={userHitEffect.key}
                    style={{
                      position: 'absolute',
                      top: '-12px',
                      right: '0',
                      backgroundColor: userHitEffect.isBlocked ? '#0284C7' : userHitEffect.isCrit ? '#F59E0B' : '#EF4444',
                      color: '#FFF',
                      fontWeight: '900',
                      fontSize: userHitEffect.isCrit ? '15px' : '13px',
                      padding: '4px 10px',
                      borderRadius: '10px',
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
                    }}
                  >
                    {userHitEffect.label}
                  </div>
                )}
              </div>

              {/* CENTER ROUND & 1:30 TIMER */}
              <div style={{ textAlign: 'center', minWidth: '124px' }}>
                <div style={{ fontSize: '12px', fontWeight: '900', color: 'var(--text-muted)', marginBottom: '6px' }}>
                  {isRankedMode ? '🏆 랭크전' : '🎮 일반전'} · 라운드 {roundNumber}
                </div>
                <div
                  style={{
                    fontSize: '26px',
                    fontWeight: '900',
                    color: matchTimeLeft <= 15 ? '#EF4444' : '#10B981',
                    backgroundColor: matchTimeLeft <= 15 ? 'rgba(239, 68, 68, 0.16)' : 'rgba(16, 185, 129, 0.16)',
                    border: `2px solid ${matchTimeLeft <= 15 ? '#EF4444' : '#10B981'}`,
                    padding: '6px 16px',
                    borderRadius: '16px',
                    display: 'inline-block',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  ⏱️ {formatTime(matchTimeLeft)}
                </div>
              </div>

              {/* OPPONENT HP SIDE */}
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', marginBottom: '10px' }}>
                  <div style={{ minWidth: 0, flex: 1, textAlign: 'right' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '11px', fontWeight: '900', backgroundColor: oppReady ? '#10B981' : 'rgba(239, 68, 68, 0.16)', color: oppReady ? '#FFF' : '#EF4444', padding: '2px 8px', borderRadius: '8px' }}>
                        {oppReady ? '✅ 선택 완료' : '⏳ 풀이/선택 중'}
                      </span>
                      <span style={{ fontSize: '16px', fontWeight: '900', color: 'var(--text-main)' }}>{opponent.name}</span>
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: '900', color: oppHp <= 20 ? '#EF4444' : '#F97316' }}>
                      HP {oppHp} / {MAX_HP}
                    </div>
                  </div>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <div style={{ width: '50px', height: '50px', borderRadius: '50%', backgroundColor: '#EF4444', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', color: '#FFF', border: oppReady ? '3px solid #10B981' : '2px solid #DC2626', overflow: 'hidden' }}>
                      {opponent.avatarUrl ? (
                        <img src={opponent.avatarUrl} alt={opponent.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        opponent.avatarEmoji || '👧'
                      )}
                    </div>
                    <div style={{ position: 'absolute', bottom: '-4px', left: '-6px' }}>
                      <RankSVGIcon tierGroup={(opponentRank?.tierGroup || 'bronze') as any} subTier={opponentRank?.subTier || '1'} size={22} />
                    </div>
                  </div>
                </div>

                {/* Opponent HP Track */}
                <div style={{ width: '100%', height: '18px', backgroundColor: 'rgba(15, 23, 42, 0.2)', borderRadius: '9999px', overflow: 'hidden', border: '1.5px solid var(--border-color)' }}>
                  <div
                    style={{
                      width: `${(oppHp / MAX_HP) * 100}%`,
                      height: '100%',
                      background: getHpBarColor(oppHp),
                      borderRadius: '9999px',
                      marginLeft: 'auto',
                      transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  />
                </div>

                {oppHitEffect && (
                  <div
                    key={oppHitEffect.key}
                    style={{
                      position: 'absolute',
                      top: '-12px',
                      left: '0',
                      backgroundColor: oppHitEffect.isBlocked ? '#0284C7' : oppHitEffect.isCrit ? '#F59E0B' : '#10B981',
                      color: '#FFF',
                      fontWeight: '900',
                      fontSize: oppHitEffect.isCrit ? '15px' : '13px',
                      padding: '4px 10px',
                      borderRadius: '10px',
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
                    }}
                  >
                    {oppHitEffect.label}
                  </div>
                )}
              </div>
            </div>

            {/* ACTIVE COMBAT CARD */}
            <div
              style={{
                backgroundColor: 'var(--card-bg)',
                borderRadius: '24px',
                border: `2px solid ${
                  roundPhase === 'choosing'
                    ? '#F59E0B'
                    : roundPhase === 'resolving'
                    ? '#8B5CF6'
                    : roundPhase === 'waiting_opponent'
                    ? '#3B82F6'
                    : '#10B981'
                }`,
                padding: '28px 32px',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                boxShadow: 'var(--shadow-soft)',
              }}
            >
              {/* Phase Banner */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '12px 18px',
                  borderRadius: '14px',
                  marginBottom: '20px',
                  backgroundColor:
                    roundPhase === 'choosing'
                      ? 'rgba(245, 158, 11, 0.18)'
                      : roundPhase === 'waiting_opponent'
                      ? 'rgba(59, 130, 246, 0.16)'
                      : roundPhase === 'resolving'
                      ? 'rgba(139, 92, 246, 0.18)'
                      : 'rgba(16, 185, 129, 0.16)',
                  border: `1.5px solid ${
                    roundPhase === 'choosing'
                      ? '#F59E0B'
                      : roundPhase === 'waiting_opponent'
                      ? '#3B82F6'
                      : roundPhase === 'resolving'
                      ? '#8B5CF6'
                      : '#10B981'
                  }`,
                }}
              >
                <div style={{ fontSize: '15px', fontWeight: '900', color: 'var(--text-main)' }}>
                  {roundPhase === 'solving' && `⚔️ 라운드 ${roundNumber} · 문제를 맞히고 [공격] 또는 [방어]를 선택하세요! (양쪽 완료 시 진행)`}
                  {roundPhase === 'choosing' && '🎉 정답입니다! [공격하기] 또는 [방어하기]를 선택해 확정하세요!'}
                  {roundPhase === 'waiting_opponent' && `⏳ 내 선택 완료! ${opponent.name}님이 풀이 및 선택을 마치면 즉시 대결이 진행됩니다...`}
                  {roundPhase === 'resolving' && `⚡ 라운드 ${roundNumber} 결과 공개!`}
                </div>
                <span style={{ fontSize: '12px', fontWeight: '800', color: 'var(--text-muted)' }}>
                  난이도: {currentQ.difficulty} · {currentQ.type === 'short-answer' ? '✍️ 주관식' : '🔘 객관식'}
                </span>
              </div>

              {/* PHASE 1: SOLVING QUESTION */}
              {roundPhase === 'solving' && (
                <>
                  <h2 style={{ fontSize: '21px', fontWeight: '800', color: 'var(--text-main)', lineHeight: '1.6', marginBottom: '24px' }}>
                    {currentQ.question}
                  </h2>

                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    {currentQ.type === 'short-answer' ? (
                      <div style={{ display: 'flex', gap: '12px' }}>
                        <input
                          type="text"
                          value={shortAnswerInput}
                          onChange={(e) => setShortAnswerInput(e.target.value)}
                          autoFocus
                          placeholder="정답을 입력하세요!"
                          style={{
                            flex: 1,
                            padding: '16px 20px',
                            borderRadius: '16px',
                            border: '2px solid var(--border-color)',
                            fontSize: '18px',
                            fontWeight: '700',
                            backgroundColor: 'var(--input-bg)',
                            color: 'var(--text-main)',
                            outline: 'none',
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handlePlayerAnswerSubmit(null);
                          }}
                        />
                        <button
                          onClick={() => handlePlayerAnswerSubmit(null)}
                          style={{
                            padding: '16px 28px',
                            backgroundColor: '#10B981',
                            color: '#FFF',
                            border: 'none',
                            borderRadius: '16px',
                            fontSize: '18px',
                            fontWeight: '900',
                            cursor: 'pointer',
                          }}
                        >
                          제출
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
                        {currentQ.options.map((opt, idx) => (
                          <button
                            key={idx}
                            onClick={() => {
                              setSelectedOption(idx);
                              handlePlayerAnswerSubmit(idx);
                            }}
                            style={{
                              padding: '18px 22px',
                              borderRadius: '18px',
                              border: `2.5px solid ${selectedOption === idx ? '#3B82F6' : 'var(--border-color)'}`,
                              backgroundColor: 'var(--input-bg)',
                              color: 'var(--text-main)',
                              fontSize: '16px',
                              fontWeight: '800',
                              textAlign: 'left',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <span style={{ color: '#3B82F6', marginRight: '10px' }}>{idx + 1}.</span> {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* PHASE 2: CHOOSING ATTACK vs DEFEND */}
              {roundPhase === 'choosing' && (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px', padding: '12px 0' }}>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '42px', marginBottom: '6px' }}>⚡</div>
                    <h2 style={{ fontSize: '26px', fontWeight: '900', color: 'var(--text-main)', margin: '0 0 6px 0' }}>
                      행동을 선택하세요!
                    </h2>
                    <p style={{ fontSize: '14px', fontWeight: '700', color: 'var(--text-muted)', margin: 0 }}>
                      {oppReady
                        ? `✅ ${opponent.name}님이 이미 선택을 마쳤습니다! 지금 선택하면 바로 라운드가 진행됩니다.`
                        : `${opponent.name}님도 풀이/선택을 완료하면 두 행동이 동시에 실행됩니다.`}
                    </p>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px', width: '100%', maxWidth: '640px' }}>
                    <button
                      onClick={() => handleChooseAction('attack')}
                      style={{
                        padding: '28px 22px',
                        borderRadius: '22px',
                        backgroundColor: 'rgba(239, 68, 68, 0.9)',
                        border: '2.5px solid #FCA5A5',
                        color: '#FFFFFF',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '8px',
                        boxShadow: '0 10px 28px rgba(239, 68, 68, 0.4)',
                      }}
                    >
                      <span style={{ fontSize: '42px' }}>⚔️</span>
                      <span style={{ fontSize: '24px', fontWeight: '900' }}>{t.attackBtn}</span>
                      <span style={{ fontSize: '13px', fontWeight: '700', opacity: 0.92 }}>
                        15 데미지 (20% 치명타 30 데미지)
                      </span>
                    </button>

                    <button
                      onClick={() => handleChooseAction('defend')}
                      style={{
                        padding: '28px 22px',
                        borderRadius: '22px',
                        backgroundColor: 'rgba(14, 165, 233, 0.9)',
                        border: '2.5px solid #7DD3FC',
                        color: '#FFFFFF',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '8px',
                        boxShadow: '0 10px 28px rgba(14, 165, 233, 0.4)',
                      }}
                    >
                      <span style={{ fontSize: '42px' }}>🛡️</span>
                      <span style={{ fontSize: '24px', fontWeight: '900' }}>{t.defendBtn}</span>
                      <span style={{ fontSize: '13px', fontWeight: '700', opacity: 0.92, textAlign: 'center' }}>
                        상대가 공격 시 데미지 완전 무시<br />(상대가 방어/오답 시 소멸)
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE 3: WAITING FOR OPPONENT TO FINISH SOLVING & CHOOSING */}
              {roundPhase === 'waiting_opponent' && userLockedAction && (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: '16px', padding: '20px' }}>
                  <div style={{ fontSize: '56px' }}>⏳</div>
                  <h2 style={{ fontSize: '24px', fontWeight: '900', color: 'var(--text-main)', margin: 0 }}>
                    {opponent.name}님의 풀이 및 선택을 기다리는 중...
                  </h2>
                  <div style={{ padding: '12px 24px', borderRadius: '16px', backgroundColor: 'var(--input-bg)', border: '1.5px solid var(--border-color)', fontSize: '16px', fontWeight: '900', color: 'var(--text-main)' }}>
                    내 확정 행동: <span style={{ color: userLockedAction.action === 'attack' ? '#EF4444' : userLockedAction.action === 'defend' ? '#0EA5E9' : '#94A3B8' }}>
                      {userLockedAction.action === 'attack' ? '⚔️ 공격 준비 완료' : userLockedAction.action === 'defend' ? '🛡️ 방어 준비 완료' : '💨 오답 (행동 불가)'}
                    </span>
                  </div>
                  {wrongAnswerReveal && (
                    <div style={{ fontSize: '13px', fontWeight: '800', color: '#EF4444' }}>
                      정답: {wrongAnswerReveal}
                    </div>
                  )}
                </div>
              )}

              {/* PHASE 4: SIMULTANEOUS CLASH RESOLUTION */}
              {roundPhase === 'resolving' && clashSummary && (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px', padding: '12px' }}>
                  <div
                    style={{
                      padding: '14px 24px',
                      borderRadius: '16px',
                      backgroundColor: 'rgba(139, 92, 246, 0.16)',
                      border: '1.5px solid #8B5CF6',
                      fontSize: '17px',
                      fontWeight: '900',
                      color: 'var(--text-main)',
                      textAlign: 'center',
                    }}
                  >
                    {clashSummary.headline}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '20px', width: '100%', maxWidth: '680px' }}>
                    <div style={{ padding: '20px', borderRadius: '20px', backgroundColor: 'var(--input-bg)', border: '2px solid #3B82F6', textAlign: 'center' }}>
                      <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '6px' }}>
                        {currentUser?.name} (나)
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: '900', color: 'var(--text-main)' }}>
                        {formatActionLabel(clashSummary.userAction)}
                      </div>
                      {clashSummary.userDamageTaken > 0 && (
                        <div style={{ marginTop: '6px', fontSize: '14px', fontWeight: '900', color: '#EF4444' }}>
                          피격 -{clashSummary.userDamageTaken} HP
                        </div>
                      )}
                      {clashSummary.userBlocked && (
                        <div style={{ marginTop: '6px', fontSize: '14px', fontWeight: '900', color: '#0EA5E9' }}>
                          🛡️ 데미지 0 (방어 성공!)
                        </div>
                      )}
                    </div>

                    <div style={{ fontSize: '28px', fontWeight: '900', color: '#F59E0B' }}>VS</div>

                    <div style={{ padding: '20px', borderRadius: '20px', backgroundColor: 'var(--input-bg)', border: '2px solid #EF4444', textAlign: 'center' }}>
                      <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '6px' }}>
                        {opponent.name} (상대)
                      </div>
                      <div style={{ fontSize: '20px', fontWeight: '900', color: 'var(--text-main)' }}>
                        {formatActionLabel(clashSummary.oppAction)}
                      </div>
                      {clashSummary.oppDamageTaken > 0 && (
                        <div style={{ marginTop: '6px', fontSize: '14px', fontWeight: '900', color: '#10B981' }}>
                          피해 -{clashSummary.oppDamageTaken} HP
                        </div>
                      )}
                      {clashSummary.oppBlocked && (
                        <div style={{ marginTop: '6px', fontSize: '14px', fontWeight: '900', color: '#0EA5E9' }}>
                          🛡️ 데미지 0 (방어됨!)
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* MATCH RESULT VIEW (Ranked) */}
        {battleState === 'result' && isRankedMode && (
          <RankResultOverlay
            isPlacement={isBattlePlacement}
            prevRank={battlePrevRank}
            newRank={resultRank}
            pointsDelta={pointsChange}
            totalPoints={updatedTotalPoints}
            matchTitle={
              isBattlePlacement
                ? `🎯 1v1 배치 랭크전 · ${matchWinner === 'user' ? '승리!' : '패배'}`
                : `⚔️ 1v1 랭크전 · ${matchWinner === 'user' ? '승리!' : '패배'}`
            }
            matchDetails={
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    backgroundColor: matchWinner === 'user' ? 'rgba(16, 185, 129, 0.22)' : 'rgba(239, 68, 68, 0.22)',
                    border: `1.5px solid ${matchWinner === 'user' ? '#10B981' : '#EF4444'}`,
                    color: matchWinner === 'user' ? '#34D399' : '#FCA5A5',
                    padding: '6px 18px',
                    borderRadius: '9999px',
                    fontSize: '14px',
                    fontWeight: '900',
                  }}
                >
                  {winReasonLabel}
                </div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '14px',
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    padding: '10px 24px',
                    borderRadius: '9999px',
                    color: '#FFFFFF',
                    fontSize: '14px',
                    fontWeight: '800',
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                  }}
                >
                  <span>👦 {currentUser?.name} <b style={{ color: '#34D399' }}>HP {userHp}</b></span>
                  <span style={{ opacity: 0.6 }}>VS</span>
                  <span>{opponent.avatarEmoji} {opponent.name} <b style={{ color: '#F87171' }}>HP {oppHp}</b></span>
                  <span style={{ opacity: 0.5 }}>|</span>
                  <span>정답 {userCorrectCount} · 💥 {userCritCount} · 🛡️ 방어 {userBlockCount}</span>
                </div>
              </div>
            }
            onContinue={() => {
              playClickSound();
              router.push('/');
            }}
            continueText="홈으로 나가기"
            onRetry={() => {
              playClickSound();
              setBattleState('selection');
            }}
            retryText="다시 대결하기"
          />
        )}

        {/* CASUAL MATCH RESULT OVERLAY */}
        {battleState === 'result' && !isRankedMode && (
          <div
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              width: '100vw',
              height: '100vh',
              backgroundColor: 'rgba(10, 14, 23, 0.92)',
              backdropFilter: 'blur(16px)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px',
            }}
          >
            <div
              style={{
                maxWidth: '560px',
                width: '100%',
                backgroundColor: 'rgba(30, 41, 59, 0.85)',
                border: `2px solid ${matchWinner === 'user' ? '#10B981' : '#EF4444'}`,
                borderRadius: '28px',
                padding: '36px 32px',
                textAlign: 'center',
                color: '#FFFFFF',
                boxShadow: '0 24px 60px rgba(0,0,0,0.5)',
              }}
            >
              <div style={{ fontSize: '64px', marginBottom: '12px' }}>
                {matchWinner === 'user' ? '🏆' : '💪'}
              </div>
              <div style={{ fontSize: '13px', fontWeight: '800', color: 'rgba(255,255,255,0.65)', marginBottom: '6px' }}>
                🎮 1v1 일반전 결과 (랭크 변동 없음)
              </div>
              <h2 style={{ fontSize: '36px', fontWeight: '900', color: matchWinner === 'user' ? '#34D399' : '#F87171', margin: '0 0 14px 0' }}>
                {matchWinner === 'user' ? '승리했습니다!' : '아쉽게 패배했습니다'}
              </h2>
              <div
                style={{
                  display: 'inline-block',
                  backgroundColor: matchWinner === 'user' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                  border: `1.5px solid ${matchWinner === 'user' ? '#10B981' : '#EF4444'}`,
                  padding: '6px 18px',
                  borderRadius: '9999px',
                  fontSize: '14px',
                  fontWeight: '900',
                  marginBottom: '22px',
                }}
              >
                {winReasonLabel}
              </div>

              <div
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  borderRadius: '18px',
                  padding: '18px 20px',
                  marginBottom: '28px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  fontSize: '15px',
                  fontWeight: '800',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center' }}>
                  <span>👦 {currentUser?.name} <b style={{ color: '#34D399' }}>HP {userHp}</b></span>
                  <span style={{ opacity: 0.5 }}>VS</span>
                  <span>{opponent.avatarEmoji} {opponent.name} <b style={{ color: '#F87171' }}>HP {oppHp}</b></span>
                </div>
                <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.75)' }}>
                  정답: <b>{userCorrectCount}회</b> · 치명타: <b>💥 {userCritCount}회</b> · 방어 성공: <b>🛡️ {userBlockCount}회</b>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
                <button
                  onClick={() => {
                    playClickSound();
                    setBattleState('selection');
                  }}
                  style={{
                    padding: '14px 26px',
                    borderRadius: '16px',
                    backgroundColor: 'rgba(255, 255, 255, 0.12)',
                    border: '1.5px solid rgba(255, 255, 255, 0.25)',
                    color: '#FFFFFF',
                    fontSize: '15px',
                    fontWeight: '800',
                    cursor: 'pointer',
                  }}
                >
                  🔄 다시 대결하기
                </button>
                <button
                  onClick={() => {
                    playClickSound();
                    router.push('/');
                  }}
                  style={{
                    padding: '14px 32px',
                    borderRadius: '16px',
                    backgroundColor: '#3B82F6',
                    border: 'none',
                    color: '#FFFFFF',
                    fontSize: '16px',
                    fontWeight: '900',
                    cursor: 'pointer',
                  }}
                >
                  홈으로 나가기 ➔
                </button>
              </div>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
