/* eslint-disable react-hooks/exhaustive-deps */
import React, { useEffect } from "react";
import { UnityContext } from "react-unity-webgl";
import { useLocation } from "react-router";
import { io } from "socket.io-client";
import { toast } from "react-toastify";
import { config } from "./config";
import { playBetSound, playCashoutSound } from "./components/game-audio";
import { supabase } from "./supabase";

export interface BettedUserType {
  name: string;
  betAmount: number;
  cashOut: number;
  cashouted: boolean;
  target: number;
  img: string;
  bot?: boolean;
}

export interface UserType {
  userId: string;
  balance: number;
  userType: boolean;
  img: string;
  userName: string;
  f: {
    auto: boolean;
    betted: boolean;
    cashouted: boolean;
    betAmount: number;
    cashAmount: number;
    target: number;
  };
  s: {
    auto: boolean;
    betted: boolean;
    cashouted: boolean;
    betAmount: number;
    cashAmount: number;
    target: number;
  };
}

export interface PlayerType {
  auto: boolean;
  betted: boolean;
  cashouted: boolean;
  betAmount: number;
  cashAmount: number;
  target: number;
}

interface GameStatusType {
  currentNum: number;
  currentSecondNum: number;
  GameState: string;
  time: number;
}

interface GameBetLimit {
  maxBet: number;
  minBet: number;
}

interface GameControls {
  bettingEnabled: boolean;
  cashoutsEnabled: boolean;
  maxMultiplier: number;
}

export interface FairnessProof {
  roundId: string;
  nonce: number;
  serverSeed: string;
  serverSeedHash: string;
  maxMultiplier: number;
  crashPoint: number;
}

interface FairnessState {
  current: { roundId: string; nonce: number; serverSeedHash: string; maxMultiplier: number } | null;
  previous: FairnessProof | null;
  algorithm: string;
}

declare interface GameHistory {
  _id: number;
  betAmount: number;
  cashoutAt: number | null;
  payout: number;
  status: "active" | "cashed_out" | "lost";
  date: number;
}

interface UserStatusType {
  fbetState: boolean;
  fbetted: boolean;
  sbetState: boolean;
  sbetted: boolean;
}

interface ContextDataType {
  myBets: GameHistory[];
  width: number;
  userInfo: UserType;
  fautoCashoutState: boolean;
  fautoCound: number;
  finState: boolean;
  fdeState: boolean;
  fsingle: boolean;
  fincrease: number;
  fdecrease: number;
  fsingleAmount: number;
  fdefaultBetAmount: number;
  sautoCashoutState: boolean;
  sautoCound: number;
  sincrease: number;
  sdecrease: number;
  ssingleAmount: number;
  sinState: boolean;
  sdeState: boolean;
  ssingle: boolean;
  sdefaultBetAmount: number;
}

interface ContextType extends GameBetLimit, GameControls, UserStatusType, GameStatusType {
  state: ContextDataType;
  unityState: boolean;
  unityLoading: boolean;
  currentProgress: number;
  bettedUsers: BettedUserType[];
  previousHand: BettedUserType[];
  history: number[];
  fairness: FairnessState;
  rechargeState: boolean;
  myUnityContext: UnityContext | null;
  unityReadyToUnmount: boolean;
  currentTarget: number;
  setCurrentTarget(attrs: Partial<number>);
  update(attrs: Partial<ContextDataType>);
  getMyBets();
  updateUserBetState(attrs: Partial<UserStatusType>);
}

const init_state = {
  myBets: [],
  width: 1500,
  userInfo: {
    userId: "",
    balance: 0,
    userType: false,
    img: "",
    userName: "",
    f: {
      auto: false,
      betted: false,
      cashouted: false,
      cashAmount: 0,
      betAmount: 20,
      target: 2,
    },
    s: {
      auto: false,
      betted: false,
      cashouted: false,
      cashAmount: 0,
      betAmount: 20,
      target: 2,
    },
  },
  fautoCashoutState: false,
  fautoCound: 0,
  finState: false,
  fdeState: false,
  fsingle: false,
  fincrease: 0,
  fdecrease: 0,
  fsingleAmount: 0,
  fdefaultBetAmount: 20,
  sautoCashoutState: false,
  sautoCound: 0,
  sincrease: 0,
  sdecrease: 0,
  ssingleAmount: 0,
  sinState: false,
  sdeState: false,
  ssingle: false,
  sdefaultBetAmount: 20,
} as ContextDataType;

const Context = React.createContext<ContextType>(null!);

function waitForUnityInstance(context: UnityContext): Promise<void> {
  if (context.unityInstance) return Promise.resolve();

  return new Promise((resolve) => {
    const onSettled = () => resolve();
    context.on("loaded", onSettled);
    context.on("error", onSettled);
    if (context.unityInstance) resolve();
  });
}

export const socket = io(config.wss);

function authenticateSocket(accessToken: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const authenticate = () => {
      socket.emit("authenticate", accessToken, (result: { error?: string }) => {
        if (result?.error) reject(new Error(result.error));
        else resolve();
      });
    };
    if (socket.connected) authenticate();
    else {
      socket.once("connect", authenticate);
      socket.connect();
    }
  });
}

export const login = async (identifier: string, password: string, method: "email" | "phone") => {
  const credentials = method === "email"
    ? { email: identifier, password }
    : { phone: identifier, password };
  const { data, error } = await supabase.auth.signInWithPassword(credentials);
  if (error) throw error;
  if (!data.session) throw new Error("Sign-in did not create an authenticated session.");
  await authenticateSocket(data.session.access_token);
};

export const signup = async (identifier: string, password: string, method: "email" | "phone") => {
  const { data, error } = method === "email"
    ? await supabase.auth.signUp({ email: identifier, password })
    : await supabase.auth.signUp({
      phone: identifier,
      password,
      options: { data: { phone: identifier } },
    });
  if (error) throw error;
  if (!data.session) return false;
  await authenticateSocket(data.session.access_token);
  return true;
};

export const logout = async () => {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  socket.emit("logout");
};

export const deposit = (amount: number, paymentMethod: string, receiptReference: string) => {
  socket.emit("deposit", { amount, paymentMethod, receiptReference });
};

export const callCashOut = (at: number, index: "f" | "s") => {
  let data = { type: index, endTarget: at };
  socket.emit("cashOut", data);
};

let fIncreaseAmount = 0;
let fDecreaseAmount = 0;
let sIncreaseAmount = 0;
let sDecreaseAmount = 0;

let newState;
let newBetState;

export const Provider = ({ children }: any) => {
  const location = useLocation();
  const token = new URLSearchParams(location.search).get("cert");
  const [state, setState] = React.useState<ContextDataType>(init_state);
  const [myUnityContext, setMyUnityContext] = React.useState<UnityContext | null>(null);
  const [unityReadyToUnmount, setUnityReadyToUnmount] = React.useState(true);
  const unityShutdown = React.useRef<{ context: UnityContext; promise: Promise<void> } | null>(null);

  newState = state;
  const [unity, setUnity] = React.useState({
    unityState: false,
    unityLoading: false,
    currentProgress: 0,
  });
  const [gameState, setGameState] = React.useState({
    currentNum: 0,
    currentSecondNum: 0,
    GameState: "",
    time: 0,
  });

  const [bettedUsers, setBettedUsers] = React.useState<BettedUserType[]>([]);
  const update = (attrs: Partial<ContextDataType>) => {
    setState({ ...state, ...attrs });
  };
  const [previousHand, setPreviousHand] = React.useState<BettedUserType[]>([]);
  const [history, setHistory] = React.useState<number[]>([]);
  const [fairness, setFairness] = React.useState<FairnessState>({
    current: null,
    previous: null,
    algorithm: "",
  });
  const [userBetState, setUserBetState] = React.useState<UserStatusType>({
    fbetState: false,
    fbetted: false,
    sbetState: false,
    sbetted: false,
  });
  newBetState = userBetState;
  const [rechargeState, setRechargeState] = React.useState(false);
  const [currentTarget, setCurrentTarget] = React.useState(0);
  const updateUserBetState = (attrs: Partial<UserStatusType>) => {
    setUserBetState({ ...userBetState, ...attrs });
  };

  const [betLimit, setBetLimit] = React.useState<GameBetLimit>({
    maxBet: 1000,
    minBet: 1,
  });
  const [gameControls, setGameControls] = React.useState<GameControls>({
    bettingEnabled: true,
    cashoutsEnabled: true,
    maxMultiplier: 20,
  });
  React.useEffect(() => {
    if (location.pathname === "/game") {
      setUnityReadyToUnmount(false);
      if (myUnityContext) return;

      const gameUnityContext = new UnityContext({
        loaderUrl: "unity/AirCrash.loader.js",
        dataUrl: "unity/AirCrash.data.unityweb",
        frameworkUrl: "unity/AirCrash.framework.js.unityweb",
        codeUrl: "unity/AirCrash.wasm.unityweb",
      });
      setMyUnityContext(gameUnityContext);

      gameUnityContext.on("GameController", function (message) {
        if (message === "Ready") {
          setUnity({
            currentProgress: 100,
            unityLoading: true,
            unityState: true,
          });
        }
      });
      gameUnityContext.on("progress", (progression) => {
        const currentProgress = progression * 100;
        if (progression === 1) {
          setUnity({ currentProgress, unityLoading: true, unityState: true });
        } else {
          setUnity({ currentProgress, unityLoading: false, unityState: false });
        }
      });
      return;
    }

    if (!myUnityContext) {
      setUnity({ currentProgress: 0, unityLoading: false, unityState: false });
      setUnityReadyToUnmount(true);
      return;
    }

    setUnityReadyToUnmount(false);
    const gameUnityContext = myUnityContext;
    let shutdown = unityShutdown.current;
    if (!shutdown || shutdown.context !== gameUnityContext) {
      const promise = (async () => {
        if (!gameUnityContext.unityInstance) {
          await waitForUnityInstance(gameUnityContext);
        }
        if (gameUnityContext.unityInstance) {
          await gameUnityContext.quitUnityInstance();
        }
        gameUnityContext.removeAllEventListeners();
      })();
      shutdown = { context: gameUnityContext, promise };
      unityShutdown.current = shutdown;
    }

    void shutdown.promise.then(() => {
      if (unityShutdown.current?.context === gameUnityContext) {
        unityShutdown.current = null;
      }
      setMyUnityContext((current) => current === gameUnityContext ? null : current);
      setUnity({ currentProgress: 0, unityLoading: false, unityState: false });
      setUnityReadyToUnmount(true);
    }).catch((error: unknown) => {
      if (unityShutdown.current?.context === gameUnityContext) {
        unityShutdown.current = null;
      }
      console.error("Unable to safely shut down the Unity game.", error);
      toast.error("The game could not be closed safely. Please try leaving again.");
    });
  }, [location.pathname, myUnityContext]);

  React.useEffect(() => {
    const enterRoom = async () => {
      socket.emit("enterRoom", { token });
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        toast.error(`Unable to restore your session: ${error.message}`);
        return;
      }
      if (data.session) {
        try {
          await authenticateSocket(data.session.access_token);
        } catch (authError) {
          toast.error(authError instanceof Error ? authError.message : "Unable to authenticate with the game server.");
        }
      }
    };
    socket.on("connect", enterRoom);
    if (socket.connected) void enterRoom();

    socket.on("bettedUserInfo", (bettedUsers: BettedUserType[]) => {
      setBettedUsers(bettedUsers);
    });

    socket.on("myBetState", (user: UserType) => {
      setUserBetState((current) => ({
        ...current,
        fbetState: false,
        fbetted: user.f.betted,
        sbetState: false,
        sbetted: user.s.betted,
      }));
    });

    socket.on("myInfo", (user: UserType) => {
      setState((current) => ({
        ...current,
        userInfo: {
          ...current.userInfo,
          balance: user.balance,
          userType: user.userType,
          userName: user.userName,
        },
      }));
    });

    socket.on("history", (history: any) => {
      setHistory(history);
    });

    socket.on("gameState", (gameState: GameStatusType) => {
      setGameState(gameState);
    });

    socket.on("previousHand", (previousHand: BettedUserType[]) => {
      setPreviousHand(previousHand);
    });

    socket.on("fairness", (fairnessState: FairnessState) => {
      setFairness(fairnessState);
    });

    socket.on("finishGame", (user: UserType) => {
      let attrs = newState;
      let fauto = attrs.userInfo.f.auto;
      let sauto = attrs.userInfo.s.auto;
      let fbetAmount = attrs.userInfo.f.betAmount;
      let sbetAmount = attrs.userInfo.s.betAmount;
      let betStatus = newBetState;
      attrs.userInfo = user;
      attrs.userInfo.f.betAmount = fbetAmount;
      attrs.userInfo.s.betAmount = sbetAmount;
      attrs.userInfo.f.auto = fauto;
      attrs.userInfo.s.auto = sauto;
      if (!user.f.betted) {
        betStatus.fbetted = false;
        if (attrs.userInfo.f.auto) {
          if (user.f.cashouted) {
            fIncreaseAmount += user.f.cashAmount;
            if (attrs.finState && attrs.fincrease - fIncreaseAmount <= 0) {
              attrs.userInfo.f.auto = false;
              betStatus.fbetState = false;
              fIncreaseAmount = 0;
            } else if (
              attrs.fsingle &&
              attrs.fsingleAmount <= user.f.cashAmount
            ) {
              attrs.userInfo.f.auto = false;
              betStatus.fbetState = false;
            } else {
              attrs.userInfo.f.auto = true;
              betStatus.fbetState = true;
            }
          } else {
            fDecreaseAmount += user.f.betAmount;
            if (attrs.fdeState && attrs.fdecrease - fDecreaseAmount <= 0) {
              attrs.userInfo.f.auto = false;
              betStatus.fbetState = false;
              fDecreaseAmount = 0;
            } else {
              attrs.userInfo.f.auto = true;
              betStatus.fbetState = true;
            }
          }
        }
      }
      if (!user.s.betted) {
        betStatus.sbetted = false;
        if (user.s.auto) {
          if (user.s.cashouted) {
            sIncreaseAmount += user.s.cashAmount;
            if (attrs.sinState && attrs.sincrease - sIncreaseAmount <= 0) {
              attrs.userInfo.s.auto = false;
              betStatus.sbetState = false;
              sIncreaseAmount = 0;
            } else if (
              attrs.ssingle &&
              attrs.ssingleAmount <= user.s.cashAmount
            ) {
              attrs.userInfo.s.auto = false;
              betStatus.sbetState = false;
            } else {
              attrs.userInfo.s.auto = true;
              betStatus.sbetState = true;
            }
          } else {
            sDecreaseAmount += user.s.betAmount;
            if (attrs.sdeState && attrs.sdecrease - sDecreaseAmount <= 0) {
              attrs.userInfo.s.auto = false;
              betStatus.sbetState = false;
              sDecreaseAmount = 0;
            } else {
              attrs.userInfo.s.auto = true;
              betStatus.sbetState = true;
            }
          }
        }
      }
      update(attrs);
      setUserBetState(betStatus);
    });

    socket.on("getBetLimits", (betAmounts: { max: number; min: number }) => {
      setBetLimit({ maxBet: betAmounts.max, minBet: betAmounts.min });
    });

    socket.on("gameControls", (controls: GameControls) => {
      setGameControls(controls);
    });

    socket.on("recharge", () => {
      setRechargeState(true);
    });

    socket.on("error", (data) => {
      if (data.index === "f") {
        setUserBetState((current) => ({ ...current, fbetState: false }));
      } else if (data.index === "s") {
        setUserBetState((current) => ({ ...current, sbetState: false }));
      }
      toast.error(data.message);
    });

    socket.on("success", (data) => {
      if (typeof data === "string") {
        if (data === "Bet placed") playBetSound();
        if (data.startsWith("Cashed out at ")) playCashoutSound();
      }
      toast.success(data);
      void getMyBets();
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED" && session?.access_token) {
        window.setTimeout(() => {
          void authenticateSocket(session.access_token).catch((error: unknown) => {
            toast.error(error instanceof Error ? error.message : "Unable to refresh the game session.");
          });
        }, 0);
      } else if (event === "SIGNED_OUT") {
        socket.emit("logout");
      }
    });
    return () => {
      authListener.subscription.unsubscribe();
      socket.off("connect", enterRoom);
      socket.off("disconnect");
      socket.off("myBetState");
      socket.off("myInfo");
      socket.off("history");
      socket.off("gameState");
      socket.off("previousHand");
      socket.off("fairness");
      socket.off("finishGame");
      socket.off("getBetLimits");
      socket.off("gameControls");
      socket.off("recharge");
      socket.off("error");
      socket.off("success");
    };
  }, []);

  React.useEffect(() => {
    let attrs = state;
    let betStatus = userBetState;
    if (gameState.GameState === "BET") {
      if (betStatus.fbetState) {
        if (state.userInfo.f.auto) {
          if (state.fautoCound > 0) attrs.fautoCound -= 1;
          else {
            attrs.userInfo.f.auto = false;
            betStatus.fbetState = false;
            return;
          }
        }
        let data = {
          betAmount: state.userInfo.f.betAmount,
          target: state.userInfo.f.target,
          type: "f",
          auto: state.userInfo.f.auto,
        };
        if (attrs.userInfo.balance - state.userInfo.f.betAmount < 0) {
          toast.error("Your balance is not enough");
          betStatus.fbetState = false;
          betStatus.fbetted = false;
          return;
        }
        attrs.userInfo.balance -= state.userInfo.f.betAmount;
        socket.emit("playBet", data);
        betStatus.fbetState = false;
        betStatus.fbetted = true;
        // update(attrs);
        setUserBetState(betStatus);
      }
      if (betStatus.sbetState) {
        if (state.userInfo.s.auto) {
          if (state.sautoCound > 0) attrs.sautoCound -= 1;
          else {
            attrs.userInfo.s.auto = false;
            betStatus.sbetState = false;
            return;
          }
        }
        let data = {
          betAmount: state.userInfo.s.betAmount,
          target: state.userInfo.s.target,
          type: "s",
          auto: state.userInfo.s.auto,
        };
        if (attrs.userInfo.balance - state.userInfo.s.betAmount < 0) {
          toast.error("Your balance is not enough");
          betStatus.sbetState = false;
          betStatus.sbetted = false;
          return;
        }
        attrs.userInfo.balance -= state.userInfo.s.betAmount;
        socket.emit("playBet", data);
        betStatus.sbetState = false;
        betStatus.sbetted = true;
        // update(attrs);
        setUserBetState(betStatus);
      }
    }
  }, [gameState.GameState, userBetState.fbetState, userBetState.sbetState]);

  const getMyBets = async () => {
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        setState((current) => ({ ...current, myBets: [] }));
        return;
      }

      const { data, error } = await supabase
        .from("game_bets")
        .select("id, bet_amount, cashout_at, payout, status, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;

      const myBets: GameHistory[] = (data || []).map((bet) => ({
        _id: Number(bet.id),
        betAmount: Number(bet.bet_amount),
        cashoutAt: bet.cashout_at === null ? null : Number(bet.cashout_at),
        payout: Number(bet.payout),
        status: bet.status,
        date: new Date(bet.created_at).getTime(),
      }));
      setState((current) => ({ ...current, myBets }));
    } catch (error) {
      console.error("Unable to load bet history:", error);
      toast.error("Unable to load your bet history.");
    }
  };

  useEffect(() => {
    if (gameState.GameState === "BET") getMyBets();
  }, [gameState.GameState]);

  return (
    <Context.Provider
      value={{
        state: state,
        ...betLimit,
        ...gameControls,
        ...userBetState,
        ...unity,
        ...gameState,
        currentTarget,
        rechargeState,
        myUnityContext,
        unityReadyToUnmount,
        bettedUsers: [...bettedUsers],
        previousHand: [...previousHand],
        history: [...history],
        fairness,
        setCurrentTarget,
        update,
        getMyBets,
        updateUserBetState,
      }}
    >
      {children}
    </Context.Provider>
  );
};

export default Context;
