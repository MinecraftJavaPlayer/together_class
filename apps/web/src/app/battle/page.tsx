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
  UserProfile,
  RankTier,
  RANK_TIERS,
  UNRANKED_TIER,
  joinRealtimeMatchmaking,
  getRealRegisteredStudentOpponent,
  leaveBattleRoom,
  submitRealtimeTurnAttack,
  broadcastBattleTimeoutWinner,
  getActiveBattleRooms,
  RealtimeBattleRoom,
  BattleRoomPlayer,
} from '@dahamkke/shared';
import { SidebarNav } from '../components/SidebarNav';
import { RankSVGIcon } from '../components/RankSVGIcon';
import { RankResultOverlay } from '../components/RankResultOverlay';

const MAX_HP = 100;
const MATCH_DURATION_SECONDS = 60;
const NORMAL_DAMAGE = 15;
const CRIT_DAMAGE = 30;
const CRIT_CHANCE = 0.2;

type TurnOwner = 'user' | 'opponent';
type WinReason = 'ko' | 'hp' | 'random_tie';

interface ActionFeed {
  id: number;
  attacker: TurnOwner;
  action: 'attack' | 'defend' | 'miss';
  isCrit: boolean;
  wasBlocked?: boolean;
  damage: number;
  message: string;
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

  // Turn-Based HP & Shield Battle State
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [questionIndex, setQuestionIndex] = useState<number>(0);
  const [matchTimeLeft, setMatchTimeLeft] = useState<number>(MATCH_DURATION_SECONDS);
  const [userHp, setUserHp] = useState<number>(MAX_HP);
  const [oppHp, setOppHp] = useState<number>(MAX_HP);
  const [userShield, setUserShield] = useState<boolean>(false);
  const [oppShield, setOppShield] = useState<boolean>(false);
  const [currentTurn, setCurrentTurn] = useState<TurnOwner>('user');
  const [firstAttacker, setFirstAttacker] = useState<TurnOwner>('user');
  const [isCoinFlipping, setIsCoinFlipping] = useState<boolean>(false);

  // Combat Feedback & Action Choice State
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [shortAnswerInput, setShortAnswerInput] = useState<string>('');
  const [awaitingActionChoice, setAwaitingActionChoice] = useState<boolean>(false);
  const [isTurnResolving, setIsTurnResolving] = useState<boolean>(false);
  const [lastAction, setLastAction] = useState<ActionFeed | null>(null);
  const [userHitEffect, setUserHitEffect] = useState<{ label: string; isCrit: boolean; isBlocked?: boolean; key: number } | null>(null);
  const [oppHitEffect, setOppHitEffect] = useState<{ label: string; isCrit: boolean; isBlocked?: boolean; key: number } | null>(null);
  const [userCorrectCount, setUserCorrectCount] = useState<number>(0);
  const [userCritCount, setUserCritCount] = useState<number>(0);
  const [userBlockCount, setUserBlockCount] = useState<number>(0);

  // Battle Result State
  const [matchWinner, setMatchWinner] = useState<TurnOwner>('user');
  const [winReason, setWinReason] = useState<WinReason>('ko');
  const [pointsChange, setPointsChange] = useState<number>(0);
  const [updatedTotalPoints, setUpdatedTotalPoints] = useState<number>(currentUser?.points || 0);
  const [resultRank, setResultRank] = useState<RankTier>(currentRank);

  // Refs to prevent stale closures & double-finish
  const isFinishedRef = useRef<boolean>(false);
  const userHpRef = useRef<number>(MAX_HP);
  const oppHpRef = useRef<number>(MAX_HP);
  const userShieldRef = useRef<boolean>(false);
  const oppShieldRef = useRef<boolean>(false);
  const userCorrectRef = useRef<number>(0);
  const isRankedRef = useRef<boolean>(true);
  const opponentRef = useRef<BattleRoomPlayer>(opponent);
  const currentUserRef = useRef<UserProfile>(currentUser);
  const currentRankRef = useRef<RankTier>(currentRank);
  const activeRoomRef = useRef<RealtimeBattleRoom | null>(null);
  const questionsRef = useRef<QuizQuestion[]>([]);
  const turnTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiThinkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coinFlipTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { opponentRef.current = opponent; }, [opponent]);
  useEffect(() => { currentUserRef.current = currentUser; }, [currentUser]);
  useEffect(() => { currentRankRef.current = currentRank; }, [currentRank]);
  useEffect(() => { activeRoomRef.current = activeRoom; }, [activeRoom]);
  useEffect(() => { isRankedRef.current = isRankedMode; }, [isRankedMode]);

  const clearBattleTimers = useCallback(() => {
    if (turnTimeoutRef.current) {
      clearTimeout(turnTimeoutRef.current);
      turnTimeoutRef.current = null;
    }
    if (aiThinkTimeoutRef.current) {
      clearTimeout(aiThinkTimeoutRef.current);
      aiThinkTimeoutRef.current = null;
    }
    if (coinFlipTimeoutRef.current) {
      clearTimeout(coinFlipTimeoutRef.current);
      coinFlipTimeoutRef.current = null;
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
    currentRankRef.current = r;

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
  const finishBattle = useCallback((winner: TurnOwner, reason: WinReason) => {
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

  // Initialize and Launch Turn-Based HP Battle Arena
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
    setIsRankedMode(isRanked);
    isRankedRef.current = isRanked;
    setOpponent(opp);
    opponentRef.current = opp;

    // Reset HP, Shields & Timer
    userHpRef.current = MAX_HP;
    oppHpRef.current = MAX_HP;
    userShieldRef.current = false;
    oppShieldRef.current = false;
    userCorrectRef.current = 0;

    setUserHp(MAX_HP);
    setOppHp(MAX_HP);
    setUserShield(false);
    setOppShield(false);
    setMatchTimeLeft(MATCH_DURATION_SECONDS);
    setUserCorrectCount(0);
    setUserCritCount(0);
    setUserBlockCount(0);

    // Random First Attacker Selection
    const curId = currentUserRef.current?.id;
    let initialTurn: TurnOwner;
    if (targetRoom && targetRoom.player2 && targetRoom.currentTurnPlayerId) {
      initialTurn = targetRoom.currentTurnPlayerId === curId ? 'user' : 'opponent';
    } else {
      initialTurn = Math.random() < 0.5 ? 'user' : 'opponent';
    }

    setFirstAttacker(initialTurn);
    setCurrentTurn(initialTurn);
    setAwaitingActionChoice(false);
    setIsTurnResolving(false);
    setSelectedOption(null);
    setShortAnswerInput('');
    setLastAction(null);
    setUserHitEffect(null);
    setOppHitEffect(null);

    setIsCoinFlipping(true);
    setBattleState('arena');

    coinFlipTimeoutRef.current = setTimeout(() => {
      setIsCoinFlipping(false);
    }, 1350);
  }, [clearBattleTimers]);

  // Listen to Real-Time 1v1 Battle Broadcast Events across Browser Tabs
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;

    const bc = new BroadcastChannel('dahamkke_realtime_1v1_channel_v3');

    bc.onmessage = (event) => {
      const data = event.data;
      if (!data) return;

      const cur = getCurrentUser();

      // Case 1: Room Matched with another online player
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

      // Case 2: Turn Action synced from online opponent
      if (
        data.type === 'TURN_ATTACK' &&
        activeRoomRef.current &&
        data.roomId === activeRoomRef.current.roomId &&
        data.attackerId !== cur.id &&
        !isFinishedRef.current
      ) {
        const action: 'attack' | 'defend' | 'miss' = data.action || (data.isCorrect ? 'attack' : 'miss');
        const dmg: number = data.damage || 0;
        const attemptedDmg: number = data.attemptedDamage || dmg;
        const isCrit: boolean = Boolean(data.isCrit);
        const wasBlocked: boolean = Boolean(data.wasBlocked);

        setIsTurnResolving(true);

        if (action === 'attack') {
          if (wasBlocked || userShieldRef.current) {
            userShieldRef.current = false;
            setUserShield(false);
            setUserBlockCount((prev) => prev + 1);
            setUserHitEffect({ label: '🛡️ 방어 성공!', isCrit: false, isBlocked: true, key: Date.now() });
            playCorrectSound();
            setLastAction({
              id: Date.now(),
              attacker: 'opponent',
              action: 'attack',
              isCrit,
              wasBlocked: true,
              damage: 0,
              message: `🛡️ 방어 발동!! ${opponentRef.current.name}님의 ${isCrit ? '치명타 ' : ''}공격(${attemptedDmg})을 완전히 무시했습니다!`,
            });
          } else {
            const nextHp = Math.max(0, userHpRef.current - dmg);
            userHpRef.current = nextHp;
            setUserHp(nextHp);
            setUserHitEffect({ label: isCrit ? `💥 치명타 -${dmg}` : `-${dmg}`, isCrit, key: Date.now() });
            playWrongSound();
            setLastAction({
              id: Date.now(),
              attacker: 'opponent',
              action: 'attack',
              isCrit,
              damage: dmg,
              message: isCrit
                ? `💥 치명타 피격!! ${opponentRef.current.name}님의 공격으로 -${dmg} 데미지!`
                : `💢 피격! ${opponentRef.current.name}님의 공격으로 -${dmg} 데미지!`,
            });

            if (nextHp <= 0) {
              turnTimeoutRef.current = setTimeout(() => {
                finishBattle('opponent', 'ko');
              }, 700);
              return;
            }
          }
        } else if (action === 'defend') {
          const hadShield = userShieldRef.current;
          userShieldRef.current = false;
          setUserShield(false);
          oppShieldRef.current = true;
          setOppShield(true);
          setLastAction({
            id: Date.now(),
            attacker: 'opponent',
            action: 'defend',
            isCrit: false,
            damage: 0,
            message: hadShield
              ? `🛡️ ${opponentRef.current.name}님이 [방어]를 선택했습니다! (내 저장된 방어 소멸)`
              : `🛡️ ${opponentRef.current.name}님이 다음 턴 공격에 대비해 [방어]를 준비했습니다!`,
          });
        } else {
          const hadShield = userShieldRef.current;
          userShieldRef.current = false;
          setUserShield(false);
          setLastAction({
            id: Date.now(),
            attacker: 'opponent',
            action: 'miss',
            isCrit: false,
            damage: 0,
            message: hadShield
              ? `💨 ${opponentRef.current.name}님이 문제를 틀렸습니다! (내 저장된 방어 소멸)`
              : `💨 ${opponentRef.current.name}님이 문제를 틀렸습니다! (0 데미지)`,
          });
        }

        turnTimeoutRef.current = setTimeout(() => {
          if (isFinishedRef.current) return;
          setQuestionIndex(data.room?.currentQuestionIndex ?? 0);
          setSelectedOption(null);
          setShortAnswerInput('');
          setAwaitingActionChoice(false);
          setIsTurnResolving(false);
          setCurrentTurn('user');
        }, 950);
      }

      // Case 3: Timeout Winner synced from host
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
  }, [startBattle, finishBattle]);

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

  // Global 1-Minute (60s) Match Timer
  useEffect(() => {
    if (battleState !== 'arena' || isCoinFlipping) return;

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
              const randomWinner: TurnOwner = Math.random() < 0.5 ? 'user' : 'opponent';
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
  }, [battleState, isCoinFlipping, finishBattle]);

  // AI Opponent Turn Simulation (Attack 75% / Defend 25% when correct; miss clears user's stored shield!)
  useEffect(() => {
    const isP2P = Boolean(activeRoom?.player2);
    if (
      battleState !== 'arena' ||
      isCoinFlipping ||
      currentTurn !== 'opponent' ||
      isTurnResolving ||
      isP2P ||
      isFinishedRef.current
    ) {
      return;
    }

    const thinkTime = Math.floor(Math.random() * 1300) + 1400; // 1.4s ~ 2.7s
    aiThinkTimeoutRef.current = setTimeout(() => {
      if (isFinishedRef.current) return;
      setIsTurnResolving(true);

      const isOppCorrect = Math.random() < 0.68;

      if (isOppCorrect) {
        // AI chooses between Attack and Defend (higher defend chance if user has shield or AI HP is low)
        const defendChance = userShieldRef.current ? 0.45 : oppHpRef.current <= 30 ? 0.35 : 0.22;
        const aiChoosesDefend = Math.random() < defendChance;

        if (aiChoosesDefend) {
          // Opponent defends -> User's previously stored shield expires!
          const hadUserShield = userShieldRef.current;
          userShieldRef.current = false;
          setUserShield(false);
          oppShieldRef.current = true;
          setOppShield(true);

          setLastAction({
            id: Date.now(),
            attacker: 'opponent',
            action: 'defend',
            isCrit: false,
            damage: 0,
            message: hadUserShield
              ? `🛡️ ${opponentRef.current.name}님이 정답 후 [방어] 선택! (내 저장된 방어 소멸)`
              : `🛡️ ${opponentRef.current.name}님이 정답 후 [방어]를 준비했습니다! (다음 턴 내 공격 무효화)`,
          });
        } else {
          // Opponent attacks (15 normal / 30 crit)
          const isCrit = Math.random() < CRIT_CHANCE;
          const dmg = isCrit ? CRIT_DAMAGE : NORMAL_DAMAGE;

          if (userShieldRef.current) {
            // User's stored defense blocks ALL damage!
            userShieldRef.current = false;
            setUserShield(false);
            setUserBlockCount((prev) => prev + 1);
            setUserHitEffect({ label: '🛡️ 방어 성공!', isCrit: false, isBlocked: true, key: Date.now() });
            playCorrectSound();

            setLastAction({
              id: Date.now(),
              attacker: 'opponent',
              action: 'attack',
              isCrit,
              wasBlocked: true,
              damage: 0,
              message: `🛡️ 방어 발동!! ${opponentRef.current.name}님의 ${isCrit ? '치명타 ' : ''}공격(${dmg} 데미지)을 완전히 무시했습니다!`,
            });
          } else {
            const nextUserHp = Math.max(0, userHpRef.current - dmg);
            userHpRef.current = nextUserHp;
            setUserHp(nextUserHp);
            setUserHitEffect({ label: isCrit ? `💥 치명타 -${dmg}` : `-${dmg}`, isCrit, key: Date.now() });
            playWrongSound();

            setLastAction({
              id: Date.now(),
              attacker: 'opponent',
              action: 'attack',
              isCrit,
              damage: dmg,
              message: isCrit
                ? `💥 상대의 치명타!! ${opponentRef.current.name}님의 공격으로 -${dmg} 데미지!`
                : `💢 피격! ${opponentRef.current.name}님의 공격으로 -${dmg} 데미지!`,
            });

            if (nextUserHp <= 0) {
              turnTimeoutRef.current = setTimeout(() => {
                finishBattle('opponent', 'ko');
              }, 700);
              return;
            }
          }
        }
      } else {
        // Opponent answered wrong -> User's stored defense expires!
        const hadUserShield = userShieldRef.current;
        userShieldRef.current = false;
        setUserShield(false);

        setLastAction({
          id: Date.now(),
          attacker: 'opponent',
          action: 'miss',
          isCrit: false,
          damage: 0,
          message: hadUserShield
            ? `💨 ${opponentRef.current.name}님이 문제를 틀렸습니다! (내 저장된 방어 소멸)`
            : `💨 ${opponentRef.current.name}님이 문제를 틀렸습니다! (0 데미지)`,
        });
      }

      turnTimeoutRef.current = setTimeout(() => {
        if (isFinishedRef.current) return;
        setQuestionIndex((prev) => (prev + 1) % Math.max(1, questionsRef.current.length));
        setSelectedOption(null);
        setShortAnswerInput('');
        setAwaitingActionChoice(false);
        setIsTurnResolving(false);
        setCurrentTurn('user');
      }, 950);
    }, thinkTime);

    return () => {
      if (aiThinkTimeoutRef.current) {
        clearTimeout(aiThinkTimeoutRef.current);
        aiThinkTimeoutRef.current = null;
      }
    };
  }, [battleState, isCoinFlipping, currentTurn, isTurnResolving, activeRoom, finishBattle]);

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

  // Step 1 of Player Turn: Submit Answer -> If Correct, prompt Attack vs Defend! If Wrong, end turn & clear opponent's stored shield.
  const handlePlayerAnswerSubmit = (optionIndex: number | null) => {
    if (
      battleState !== 'arena' ||
      isCoinFlipping ||
      currentTurn !== 'user' ||
      awaitingActionChoice ||
      isTurnResolving ||
      isFinishedRef.current
    ) {
      return;
    }

    const currentQ = questions[questionIndex];
    if (!currentQ) return;

    if (currentQ.type === 'short-answer' && !shortAnswerInput.trim()) {
      return;
    }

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
      // Prompt player to choose between Attack (15/30) and Defend!
      setAwaitingActionChoice(true);
    } else {
      // Wrong answer -> Opponent's stored defense expires!
      setIsTurnResolving(true);
      playWrongSound();

      const hadOppShield = oppShieldRef.current;
      oppShieldRef.current = false;
      setOppShield(false);

      if (activeRoomRef.current?.player2) {
        submitRealtimeTurnAttack(
          activeRoomRef.current.roomId,
          currentUserRef.current?.id || '',
          false,
          false,
          0,
          'miss'
        );
      }

      const answerLabel =
        currentQ.type === 'short-answer'
          ? currentQ.acceptableAnswers?.[0]
          : currentQ.options[currentQ.answerIndex];

      setLastAction({
        id: Date.now(),
        attacker: 'user',
        action: 'miss',
        isCrit: false,
        damage: 0,
        message: hadOppShield
          ? `💨 오답! (정답: ${answerLabel}) · 상대의 저장된 방어가 소멸되었습니다.`
          : `💨 오답! (0 데미지) · 정답: ${answerLabel}`,
      });

      turnTimeoutRef.current = setTimeout(() => {
        if (isFinishedRef.current) return;
        setQuestionIndex((prev) => (prev + 1) % Math.max(1, questionsRef.current.length));
        setSelectedOption(null);
        setShortAnswerInput('');
        setAwaitingActionChoice(false);
        setIsTurnResolving(false);
        setCurrentTurn('opponent');
      }, 950);
    }
  };

  // Step 2 of Player Turn (after correct answer): Choose Attack or Defend
  const handleChooseAction = (choice: 'attack' | 'defend') => {
    if (!awaitingActionChoice || isTurnResolving || isFinishedRef.current) return;

    playClickSound();
    setAwaitingActionChoice(false);
    setIsTurnResolving(true);

    if (choice === 'attack') {
      const isCrit = Math.random() < CRIT_CHANCE;
      const dmg = isCrit ? CRIT_DAMAGE : NORMAL_DAMAGE;

      if (activeRoomRef.current?.player2) {
        submitRealtimeTurnAttack(
          activeRoomRef.current.roomId,
          currentUserRef.current?.id || '',
          true,
          isCrit,
          dmg,
          'attack'
        );
      }

      if (oppShieldRef.current) {
        // Opponent's stored defense ignores ALL damage!
        oppShieldRef.current = false;
        setOppShield(false);
        setOppHitEffect({ label: '🛡️ 방어됨!', isCrit: false, isBlocked: true, key: Date.now() });

        setLastAction({
          id: Date.now(),
          attacker: 'user',
          action: 'attack',
          isCrit,
          wasBlocked: true,
          damage: 0,
          message: `🛡️ 상대의 방어 발동! 내 ${isCrit ? '치명타 ' : ''}공격(${dmg} 데미지)이 무시되었습니다!`,
        });
      } else {
        if (isCrit) {
          setUserCritCount((prev) => prev + 1);
        }
        const nextOppHp = Math.max(0, oppHpRef.current - dmg);
        oppHpRef.current = nextOppHp;
        setOppHp(nextOppHp);
        setOppHitEffect({ label: isCrit ? `💥 치명타 -${dmg}` : `-${dmg}`, isCrit, key: Date.now() });

        setLastAction({
          id: Date.now(),
          attacker: 'user',
          action: 'attack',
          isCrit,
          damage: dmg,
          message: isCrit
            ? `💥 치명타 발동!! (20% 확률) 상대에게 -${dmg} 데미지!!`
            : `⚔️ 공격 명중! 상대에게 -${dmg} 데미지!`,
        });

        if (nextOppHp <= 0) {
          turnTimeoutRef.current = setTimeout(() => {
            finishBattle('user', 'ko');
          }, 700);
          return;
        }
      }
    } else {
      // Player chooses Defend -> Store shield for next turn; Opponent's stored shield expires!
      const hadOppShield = oppShieldRef.current;
      oppShieldRef.current = false;
      setOppShield(false);
      userShieldRef.current = true;
      setUserShield(true);

      if (activeRoomRef.current?.player2) {
        submitRealtimeTurnAttack(
          activeRoomRef.current.roomId,
          currentUserRef.current?.id || '',
          true,
          false,
          0,
          'defend'
        );
      }

      setLastAction({
        id: Date.now(),
        attacker: 'user',
        action: 'defend',
        isCrit: false,
        damage: 0,
        message: hadOppShield
          ? `🛡️ 방어 태세 완료! (상대의 저장된 방어 소멸 · 다음 턴 상대 공격 시 데미지 무시)`
          : `🛡️ 방어 태세 완료! 다음 턴 상대가 공격하면 데미지를 완전히 무시합니다.`,
      });
    }

    turnTimeoutRef.current = setTimeout(() => {
      if (isFinishedRef.current) return;
      setQuestionIndex((prev) => (prev + 1) % Math.max(1, questionsRef.current.length));
      setSelectedOption(null);
      setShortAnswerInput('');
      setIsTurnResolving(false);
      setCurrentTurn('opponent');
    }, 900);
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

  const currentQ = questions[questionIndex];
  const opponentRank = RANK_TIERS.find((r) => r.name === opponent.rankName) || getRankByPoints(opponent.points || 0);

  const winReasonLabel =
    winReason === 'ko'
      ? matchWinner === 'user'
        ? '💥 1분 내 상대 KO 승리!'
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
              ⬅️ 홈 대시보드
            </button>
            <h1 style={{ fontSize: '26px', fontWeight: '900', color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
              ⚔️ 1v1 턴제 퀴즈 배틀
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', backgroundColor: 'var(--card-bg)', border: '1.5px solid var(--border-color)', padding: '8px 16px', borderRadius: '16px' }}>
            <RankSVGIcon tierGroup={currentRank.tierGroup as any} subTier={currentRank.subTier || '1'} size={32} />
            <div>
              <div style={{ fontSize: '13px', fontWeight: '800', color: 'var(--text-main)' }}>{currentUser?.name}</div>
              <div style={{ fontSize: '12px', fontWeight: '700', color: currentRank.color }}>
                {currentRank.tierGroup === 'unranked' ? '언랭크 (배치 미완료)' : `${currentRank.name} [${currentUser?.points ?? 0} pt]`}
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
                '🎲 랜덤 선공',
                '⚔️ 공격 15딜 (20% 치명타 30딜)',
                '🛡️ 정답 시 공격/방어 선택',
                '⏱️ 제한시간 1분',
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

                <h2 style={{ fontSize: '30px', fontWeight: '900', color: 'var(--text-main)', margin: '0 0 12px 0' }}>일반전</h2>
                <p style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-muted)', textAlign: 'center', margin: '0 0 28px 0', minHeight: '42px', lineHeight: '1.5' }}>
                  랭크 점수 부담 없이 공격/방어 심리전을<br />연습할 수 있는 1분 턴제 대전입니다.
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
                  🎮 일반전 시작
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

                <h2 style={{ fontSize: '30px', fontWeight: '900', color: 'var(--text-main)', margin: '0 0 8px 0' }}>랭크전</h2>
                <div style={{ fontSize: '15px', fontWeight: '800', color: currentRank.color, marginBottom: '12px' }}>
                  {currentRank.tierGroup === 'unranked'
                    ? '현재: 언랭크 (1회 대전으로 티어 배치)'
                    : `현재 랭크: ${currentRank.name} (${currentUser?.points ?? 0} pt)`}
                </div>
                <p style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-muted)', textAlign: 'center', margin: '0 0 28px 0', minHeight: '42px', lineHeight: '1.5' }}>
                  정답 시 공격(15/30딜)과 방어를 전략적으로 선택해<br />승리하고 랭크 포인트를 획득하세요!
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
                  🏆 랭크전 시작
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

        {/* 1v1 TURN-BASED HP & SHIELD BATTLE ARENA */}
        {battleState === 'arena' && currentQ && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', maxWidth: '940px', margin: '0 auto', width: '100%', gap: '18px' }}>

            {/* HP Bars, Shields & 1-Minute Timer Header */}
            <div style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '1.5px solid var(--border-color)', padding: '20px 24px', boxShadow: 'var(--shadow-soft)', display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: '20px' }}>

              {/* MY HP SIDE */}
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <div style={{ width: '50px', height: '50px', borderRadius: '50%', backgroundColor: '#3B82F6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', color: '#FFF', border: userShield ? '3px solid #38BDF8' : currentTurn === 'user' ? '3px solid #10B981' : '2px solid #2563EB', boxShadow: userShield ? '0 0 18px rgba(56, 189, 248, 0.7)' : currentTurn === 'user' ? '0 0 16px rgba(16, 185, 129, 0.6)' : 'none', overflow: 'hidden' }}>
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
                      {currentTurn === 'user' && !isCoinFlipping && (
                        <span style={{ fontSize: '11px', fontWeight: '900', backgroundColor: '#10B981', color: '#FFF', padding: '2px 8px', borderRadius: '8px' }}>
                          ⚔️ 내 차례
                        </span>
                      )}
                      {userShield && (
                        <span style={{ fontSize: '11px', fontWeight: '900', backgroundColor: '#0284C7', color: '#FFF', padding: '2px 8px', borderRadius: '8px', boxShadow: '0 0 10px rgba(56, 189, 248, 0.6)' }}>
                          🛡️ 방어 대기
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: '900', color: userHp <= 20 ? '#EF4444' : '#3B82F6' }}>
                      HP {userHp} / {MAX_HP}
                    </div>
                  </div>
                </div>

                {/* My HP Track */}
                <div style={{ width: '100%', height: '18px', backgroundColor: 'rgba(15, 23, 42, 0.2)', borderRadius: '9999px', overflow: 'hidden', border: userShield ? '2px solid #38BDF8' : '1.5px solid var(--border-color)' }}>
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

                {/* Floating Effect on Me */}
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

              {/* CENTER 1-MINUTE TIMER */}
              <div style={{ textAlign: 'center', minWidth: '110px' }}>
                <div style={{ fontSize: '12px', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '6px' }}>
                  {isRankedMode ? '🏆 랭크전' : '🎮 일반전'}
                </div>
                <div
                  style={{
                    fontSize: '26px',
                    fontWeight: '900',
                    color: matchTimeLeft <= 10 ? '#EF4444' : '#10B981',
                    backgroundColor: matchTimeLeft <= 10 ? 'rgba(239, 68, 68, 0.16)' : 'rgba(16, 185, 129, 0.16)',
                    border: `2px solid ${matchTimeLeft <= 10 ? '#EF4444' : '#10B981'}`,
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
                      {oppShield && (
                        <span style={{ fontSize: '11px', fontWeight: '900', backgroundColor: '#0284C7', color: '#FFF', padding: '2px 8px', borderRadius: '8px', boxShadow: '0 0 10px rgba(56, 189, 248, 0.6)' }}>
                          🛡️ 방어 대기
                        </span>
                      )}
                      {currentTurn === 'opponent' && !isCoinFlipping && (
                        <span style={{ fontSize: '11px', fontWeight: '900', backgroundColor: '#EF4444', color: '#FFF', padding: '2px 8px', borderRadius: '8px' }}>
                          ⚔️ 상대 차례
                        </span>
                      )}
                      <span style={{ fontSize: '16px', fontWeight: '900', color: 'var(--text-main)' }}>{opponent.name}</span>
                    </div>
                    <div style={{ fontSize: '13px', fontWeight: '900', color: oppHp <= 20 ? '#EF4444' : '#F97316' }}>
                      HP {oppHp} / {MAX_HP}
                    </div>
                  </div>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <div style={{ width: '50px', height: '50px', borderRadius: '50%', backgroundColor: '#EF4444', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', color: '#FFF', border: oppShield ? '3px solid #38BDF8' : currentTurn === 'opponent' ? '3px solid #F59E0B' : '2px solid #DC2626', boxShadow: oppShield ? '0 0 18px rgba(56, 189, 248, 0.7)' : currentTurn === 'opponent' ? '0 0 16px rgba(239, 68, 68, 0.6)' : 'none', overflow: 'hidden' }}>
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
                <div style={{ width: '100%', height: '18px', backgroundColor: 'rgba(15, 23, 42, 0.2)', borderRadius: '9999px', overflow: 'hidden', border: oppShield ? '2px solid #38BDF8' : '1.5px solid var(--border-color)' }}>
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

                {/* Floating Effect on Opponent */}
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

            {/* COIN FLIP FIRST ATTACKER ANNOUNCEMENT */}
            {isCoinFlipping ? (
              <div style={{ backgroundColor: 'var(--card-bg)', borderRadius: '24px', border: '2px solid #F59E0B', padding: '48px 32px', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', boxShadow: 'var(--shadow-soft)' }}>
                <div style={{ fontSize: '64px', marginBottom: '16px' }}>🎲</div>
                <div style={{ fontSize: '16px', fontWeight: '800', color: 'var(--text-muted)', marginBottom: '8px' }}>
                  랜덤 선공 추첨 완료!
                </div>
                <h2 style={{ fontSize: '30px', fontWeight: '900', color: firstAttacker === 'user' ? '#10B981' : '#EF4444', margin: 0 }}>
                  {firstAttacker === 'user'
                    ? `⚔️ ${currentUser?.name}님이 먼저 공격합니다!`
                    : `🛡️ ${opponent.name}님이 먼저 공격합니다!`}
                </h2>
              </div>
            ) : (
              /* ACTIVE COMBAT CARD */
              <div
                style={{
                  backgroundColor: 'var(--card-bg)',
                  borderRadius: '24px',
                  border: `2px solid ${awaitingActionChoice ? '#F59E0B' : currentTurn === 'user' ? '#10B981' : '#EF4444'}`,
                  padding: '28px 32px',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  boxShadow: 'var(--shadow-soft)',
                }}
              >
                {/* Turn Status Banner */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: '12px 18px',
                    borderRadius: '14px',
                    marginBottom: '18px',
                    backgroundColor: awaitingActionChoice
                      ? 'rgba(245, 158, 11, 0.18)'
                      : currentTurn === 'user'
                      ? 'rgba(16, 185, 129, 0.16)'
                      : 'rgba(239, 68, 68, 0.16)',
                    border: `1.5px solid ${awaitingActionChoice ? '#F59E0B' : currentTurn === 'user' ? '#10B981' : '#EF4444'}`,
                  }}
                >
                  <div style={{ fontSize: '15px', fontWeight: '900', color: awaitingActionChoice ? '#D97706' : currentTurn === 'user' ? '#059669' : '#DC2626' }}>
                    {awaitingActionChoice
                      ? '🎉 정답입니다! [공격] 또는 [방어] 행동을 선택하세요!'
                      : currentTurn === 'user'
                      ? '⚔️ 내 차례! 문제를 맞히면 [공격(15/30딜)] 또는 [방어]를 선택할 수 있습니다.'
                      : `🛡️ 상대 차례! ${opponent.name}님이 문제를 풀고 있습니다...`}
                  </div>
                  <span style={{ fontSize: '12px', fontWeight: '800', color: 'var(--text-muted)' }}>
                    난이도: {currentQ.difficulty} · {currentQ.type === 'short-answer' ? '✍️ 주관식' : '🔘 객관식'}
                  </span>
                </div>

                {/* Live Action Feed Banner */}
                {lastAction && !awaitingActionChoice && (
                  <div
                    key={lastAction.id}
                    style={{
                      marginBottom: '18px',
                      padding: '12px 18px',
                      borderRadius: '14px',
                      backgroundColor: lastAction.wasBlocked || lastAction.action === 'defend'
                        ? 'rgba(14, 165, 233, 0.2)'
                        : lastAction.isCrit
                        ? 'rgba(245, 158, 11, 0.22)'
                        : lastAction.attacker === 'user' && lastAction.action === 'attack'
                        ? 'rgba(16, 185, 129, 0.2)'
                        : lastAction.attacker === 'opponent' && lastAction.action === 'attack'
                        ? 'rgba(239, 68, 68, 0.2)'
                        : 'rgba(148, 163, 184, 0.2)',
                      border: `1.5px solid ${
                        lastAction.wasBlocked || lastAction.action === 'defend'
                          ? '#0EA5E9'
                          : lastAction.isCrit
                          ? '#F59E0B'
                          : lastAction.attacker === 'user' && lastAction.action === 'attack'
                          ? '#10B981'
                          : lastAction.attacker === 'opponent' && lastAction.action === 'attack'
                          ? '#EF4444'
                          : '#94A3B8'
                      }`,
                      color: 'var(--text-main)',
                      fontWeight: '900',
                      fontSize: '15px',
                      textAlign: 'center',
                    }}
                  >
                    {lastAction.message}
                  </div>
                )}

                {currentTurn === 'user' && awaitingActionChoice ? (
                  /* ACTION CHOICE PANEL: ATTACK vs DEFEND */
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px', padding: '12px 0' }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '42px', marginBottom: '6px' }}>⚡</div>
                      <h2 style={{ fontSize: '26px', fontWeight: '900', color: 'var(--text-main)', margin: '0 0 6px 0' }}>
                        행동을 선택하세요!
                      </h2>
                      <p style={{ fontSize: '14px', fontWeight: '700', color: 'var(--text-muted)', margin: 0 }}>
                        {oppShield
                          ? '⚠️ 상대가 [방어]를 대기 중입니다! 지금 공격하면 데미지가 무시됩니다.'
                          : '공격으로 체력을 깎거나, 방어로 상대의 다음 턴 공격을 무효화하세요.'}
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
                        <span style={{ fontSize: '24px', fontWeight: '900' }}>공격하기</span>
                        <span style={{ fontSize: '13px', fontWeight: '700', opacity: 0.92 }}>
                          즉시 15 데미지 (20% 치명타 30 데미지)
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
                        <span style={{ fontSize: '24px', fontWeight: '900' }}>방어하기</span>
                        <span style={{ fontSize: '13px', fontWeight: '700', opacity: 0.92, textAlign: 'center' }}>
                          다음 턴 상대 공격 시 데미지 완전 무시<br />(상대가 방어/오답 시 소멸)
                        </span>
                      </button>
                    </div>
                  </div>
                ) : currentTurn === 'user' ? (
                  /* MY TURN: INTERACTIVE QUESTION */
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
                            disabled={isTurnResolving}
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
                            disabled={isTurnResolving}
                            style={{
                              padding: '16px 28px',
                              backgroundColor: '#10B981',
                              color: '#FFF',
                              border: 'none',
                              borderRadius: '16px',
                              fontSize: '18px',
                              fontWeight: '900',
                              cursor: isTurnResolving ? 'default' : 'pointer',
                            }}
                          >
                            제출
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
                          {currentQ.options.map((opt, idx) => {
                            let bgColor = 'var(--input-bg)';
                            let borderColor = 'var(--border-color)';
                            let textColor = 'var(--text-main)';

                            if (isTurnResolving) {
                              if (idx === currentQ.answerIndex) {
                                bgColor = '#D1FAE5';
                                borderColor = '#10B981';
                                textColor = '#065F46';
                              } else if (idx === selectedOption) {
                                bgColor = '#FEE2E2';
                                borderColor = '#EF4444';
                                textColor = '#991B1B';
                              }
                            }

                            return (
                              <button
                                key={idx}
                                onClick={() => {
                                  if (isTurnResolving) return;
                                  setSelectedOption(idx);
                                  handlePlayerAnswerSubmit(idx);
                                }}
                                disabled={isTurnResolving}
                                style={{
                                  padding: '18px 22px',
                                  borderRadius: '18px',
                                  border: `2.5px solid ${borderColor}`,
                                  backgroundColor: bgColor,
                                  color: textColor,
                                  fontSize: '16px',
                                  fontWeight: '800',
                                  textAlign: 'left',
                                  cursor: isTurnResolving ? 'default' : 'pointer',
                                  transition: 'all 0.15s ease',
                                }}
                              >
                                <span style={{ color: '#3B82F6', marginRight: '10px' }}>{idx + 1}.</span> {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* OPPONENT TURN */
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '24px 12px', gap: '16px' }}>
                    <div style={{ fontSize: '56px' }}>{opponent.avatarEmoji || '👧'}</div>
                    <h3 style={{ fontSize: '22px', fontWeight: '900', color: 'var(--text-main)', margin: 0 }}>
                      {isTurnResolving
                        ? '상대의 행동 결과를 확인 중...'
                        : `${opponent.name}님이 문제를 푸는 중입니다...`}
                    </h3>
                    {userShield && (
                      <div style={{ padding: '8px 16px', borderRadius: '12px', backgroundColor: 'rgba(14, 165, 233, 0.18)', border: '1.5px solid #0EA5E9', color: '#0284C7', fontWeight: '900', fontSize: '13px' }}>
                        🛡️ 내 방어 활성화 중! 상대가 공격하면 데미지가 0으로 무효화됩니다.
                      </div>
                    )}
                    <div style={{ maxWidth: '640px', width: '100%', padding: '18px 22px', borderRadius: '18px', backgroundColor: 'var(--input-bg)', border: '1.5px dashed var(--border-color)', color: 'var(--text-muted)', fontSize: '15px', fontWeight: '700', lineHeight: '1.6' }}>
                      <div style={{ fontSize: '12px', fontWeight: '800', marginBottom: '6px', color: '#EF4444' }}>
                        상대방 출제 문제
                      </div>
                      {currentQ.question}
                    </div>
                  </div>
                )}
              </div>
            )}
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
