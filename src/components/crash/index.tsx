/* eslint-disable react-hooks/exhaustive-deps */
import React from "react";
// import { useCrashContext } from "../Main/context";
import "./crash.scss";
import Unity from "react-unity-webgl";
import propeller from "../../assets/images/propeller.png"
import Context from "../../context";

export default function WebGLStarter() {
	const { GameState, currentNum, time, unityState, myUnityContext, setCurrentTarget, maxMultiplier } = React.useContext(Context)
	const [target, setTarget] = React.useState(1);
	const [waiting, setWaiting] = React.useState(0);
	const [flag, setFlag] = React.useState(1);
	const [canvasReady, setCanvasReady] = React.useState(false);
	const containerRef = React.useRef<HTMLDivElement>(null);

	// Delay Unity mount until layout is complete - prevents "onwheel" null reference
	// (Unity 2021.2+ throws when canvas is unavailable during init or removed before quit)
	React.useEffect(() => {
		let rafId: number;
		const id = requestAnimationFrame(() => {
			rafId = requestAnimationFrame(() => {
				setCanvasReady(true);
			});
		});
		return () => {
			cancelAnimationFrame(id);
			if (rafId !== undefined) cancelAnimationFrame(rafId);
		};
	}, []);

	React.useEffect(() => {
		let myInterval: ReturnType<typeof setInterval> | undefined;
		if (GameState === "PLAYING") {
			setFlag(2);
			const getCurrentTime = () => {
				const elapsed = (Date.now() - time) / 1000;
				const liveMultiplier = Math.min(
					maxMultiplier,
					Math.pow(1.08, elapsed)
				);
				setTarget(liveMultiplier);
				setCurrentTarget(liveMultiplier);
				if (liveMultiplier > 10) setFlag(4);
				else if (liveMultiplier > 2) setFlag(3);
				else setFlag(2);
			};
			getCurrentTime();
			myInterval = setInterval(getCurrentTime, 50);
		} else if (GameState === "GAMEEND") {
			setFlag(5);
			setCurrentTarget(currentNum);
			setTarget(currentNum);
		} else if (GameState === "BET") {
			setFlag(1);
			let startWaiting = Date.now() - time;
			setTarget(1);
			setCurrentTarget(1);

			myInterval = setInterval(() => {
				setWaiting(Date.now() - startWaiting);
			}, 20);
		}
		return () => clearInterval(myInterval);
	}, [GameState, unityState])

	React.useEffect(() => {
		myUnityContext?.send("GameManager", "RequestToken", JSON.stringify({
			gameState: flag
		}));
	}, [flag, myUnityContext]);

	return (
		<div className="crash-container" ref={containerRef}>
			<div className="canvas">
				{canvasReady && myUnityContext && <Unity unityContext={myUnityContext} matchWebGLToCanvasSize={true} />}
			</div>
			<div className="crash-text-container">
				{GameState === "BET" ? (
					<div className={`crashtext wait font-9`} >
						<div className="rotate">
							<img width={100} height={100} src={propeller} alt="propellar"></img>
						</div>
						<div className="waiting-font">WAITING FOR NEXT ROUND</div>
						<div className="waiting">
							<div style={{ width: `${(5000 - waiting) * 100 / 5000}%` }}></div>
						</div>
					</div>
				) : (
					<div className={`crashtext ${GameState === "GAMEEND" && "red"}`}>
						{GameState === "GAMEEND" && <div className="flew-away">FLEW AWAY!</div>}
						<div>
							{target >= 1 ? Number(target).toFixed(2) : "1.00"} <span className="font-[900]">x</span>
						</div>
					</div>
				)}
			</div>
		</div>
	);
};

