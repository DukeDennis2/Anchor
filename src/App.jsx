import React, { useState, useEffect, useCallback, useMemo } from 'react';

// Firebase Imports
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { getFirestore, doc, setDoc, collection, query, onSnapshot, updateDoc, deleteDoc, addDoc } from 'firebase/firestore';

// Lucide Icons (used for UI elements)
const Plus = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>;
const Check = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>;
const X = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6l-12 12"/><path d="M6 6l12 12"/></svg>;
const ListTodo = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="6" height="6" rx="1"/><path d="m13 12-2 5h9"/><path d="m14 17 2 5h6"/></svg>;
const BarChart2 = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" x2="18" y1="20" y2="10"/><line x1="12" x2="12" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="14"/></svg>;
const Trash2 = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>;
const LogOut = (props) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>;


// --- Constants & Helpers ---
const FAILURE_REASONS = [
    "Lack of Planning", "Distracted by phone", "Overslept/Tired",
    "Pushed to tomorrow", "Unexpected event", "Just forgot", "Low Energy"
];

const getTodayDateKey = () => (new Date()).toISOString().split('T')[0];

// EXPLICIT CONFIGURATION provided by the user, used if environment variables are unavailable.
const EXPLICIT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyC9kxD65nxFgx8mjA1DeR7oYflFfffTcdQ",
  authDomain: "anchor-app-3bf01.firebaseapp.com",
  projectId: "anchor-app-3bf01",
  storageBucket: "anchor-app-3bf01.firebasestorage.app",
  messagingSenderId: "186837958301",
  appId: "1:186837958301:web:4d056f49ba32f4273a9e74",
  measurementId: "G-MQWY6DB9HV"
};

// --- Main App Component ---
export default function App() {
    const [tab, setTab] = useState('anchors');
    const [anchors, setAnchors] = useState([]);
    const [userId, setUserId] = useState(null);
    const [db, setDb] = useState(null);
    const [authInstance, setAuthInstance] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [appIdToUse, setAppIdToUse] = useState(null);

    // Modal state for adding and failing
    const [showAddModal, setShowAddModal] = useState(false);
    const [showReasonModal, setShowReasonModal] = useState(false);
    const [currentAnchorId, setCurrentAnchorId] = useState(null);

    const todayKey = useMemo(getTodayDateKey, []);

    // --- 1. Firebase Initialization and Authentication Listener ---
    useEffect(() => {
        // Start with the user's explicit config as the default fallback
        let configToUse = EXPLICIT_FIREBASE_CONFIG;
        let initialAuthToken = undefined;
        let determinedAppId = EXPLICIT_FIREBASE_CONFIG.projectId;

        try {
            // Attempt to use environment variables if available (Canvas requirement)
            if (typeof __firebase_config !== 'undefined' && __firebase_config) {
                configToUse = JSON.parse(__firebase_config);
                determinedAppId = typeof __app_id !== 'undefined' ? __app_id : configToUse.projectId;
                initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : undefined;
            }
        } catch (e) {
            console.error("Failed to parse Firebase config:", e);
            setError("Failed to load environment configuration.");
            setLoading(false);
            return;
        }
        setAppIdToUse(determinedAppId);

        if (!configToUse.apiKey || !configToUse.projectId) {
            console.warn("Using fallback Firebase config without API key. Data persistence will likely fail.");
        }

        try {
            const app = initializeApp(configToUse);
            const auth = getAuth(app);
            const dbInstance = getFirestore(app);

            setDb(dbInstance);
            setAuthInstance(auth);

            const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
                if (currentUser) {
                    setUserId(currentUser.uid);
                    setLoading(false);
                } else {
                    // If no user is signed in, attempt custom token sign-in once if available
                    if (initialAuthToken) {
                        try {
                            // This attempts to sign in with the environment token.
                            await signInWithCustomToken(auth, initialAuthToken);
                            // If successful, onAuthStateChanged will be called again with the user.
                        } catch (e) {
                            console.warn("Custom token failed or already attempted. Proceeding to manual auth.", e);
                            setLoading(false); // Authentication is ready for manual login/signup
                        }
                    } else {
                        setUserId(null); 
                        setLoading(false); // No token, ready for manual auth
                    }
                }
            });

            return () => unsubscribe();
        } catch (e) {
            console.error("Firebase Init Error:", e);
            setError(`Failed to initialize Firebase: ${e.message}`);
            setLoading(false);
        }
    }, []);

    // --- 2. Firestore Data Listener (Anchors) ---
    useEffect(() => {
        // CRITICAL CHECK: Only run onSnapshot when DB and a valid User ID are available
        if (!db || !userId || !appIdToUse) return;

        // Path for private user data: /artifacts/{appId}/users/{userId}/anchors
        const collectionPath = `artifacts/${appIdToUse}/users/${userId}/anchors`;

        console.log(`[Firestore Debug] Attempting to listen to: ${collectionPath} for UID: ${userId}`);

        const q = query(collection(db, collectionPath));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const fetchedAnchors = [];
            snapshot.forEach(doc => {
                fetchedAnchors.push({ id: doc.id, ...doc.data() });
            });
            setAnchors(fetchedAnchors);
            setError(null); // Clear previous errors on successful read
        }, (err) => {
            console.error(
                "[Firestore CRITICAL Error] Permission Denied:",
                `Path Attempted: ${collectionPath}`,
                `Error Details:`,
                err
            );
            setError(`Failed to load anchors data. Permission Denied. Please ensure your Firebase Security Rules match the path: /artifacts/{appId}/users/{userId}/{documents=**}`);
        });

        return () => unsubscribe();
    }, [db, userId, appIdToUse]); // Dependencies ensure this runs only after auth is ready

    // --- Core Data Operations ---

    const handleSignOut = useCallback(async () => {
        if (authInstance) {
            try {
                await signOut(authInstance);
                setAnchors([]); // Clear data on sign out
                setTab('anchors');
                setUserId(null);
                setError(null);
            } catch (e) {
                console.error("Sign out failed:", e);
                setError(`Sign out failed: ${e.message}`);
            }
        }
    }, [authInstance]);

    const calculateStreak = useCallback((history) => {
        let currentStreak = 0;
        let currentDate = new Date();
        
        // Use a date without time for consistent key generation
        const checkDay = (date) => date.toISOString().split('T')[0];

        // 1. Check if today is DONE or FAILED
        const todayEntry = history[checkDay(currentDate)];
        if (todayEntry?.status === 'FAILED') return 0;
        if (todayEntry?.status === 'DONE') currentStreak = 1;

        // 2. Check backwards from yesterday
        currentDate.setDate(currentDate.getDate() - 1);
        for(let i = 0; i < 365; i++){
            const dayKey = checkDay(currentDate);
            const entry = history[dayKey];
            if (entry?.status === 'DONE') {
                currentStreak++;
                currentDate.setDate(currentDate.getDate() - 1);
            } else {
                // FAILED or missing day breaks the streak
                break;
            }
        }
        return currentStreak;
    }, []);


    const handleCheckIn = useCallback(async (anchorId, status, reason = null) => {
        if (!db || !userId || !appIdToUse) return;

        const anchorRef = doc(db, `artifacts/${appIdToUse}/users/${userId}/anchors`, anchorId);

        try {
            await updateDoc(anchorRef, {
                // Firestore dot notation updates a map field
                [`history.${todayKey}`]: { status: status, reason: reason, timestamp: new Date().toISOString() }
            });
        } catch (e) {
            console.error("Failed to update Anchor:", e);
            setError(`Failed to save progress: ${e.message}`);
        }

        if (status === 'FAILED') {
            setShowReasonModal(false);
            setCurrentAnchorId(null);
        }

    }, [db, userId, todayKey, appIdToUse]);

    const handleDeleteAnchor = async (anchorId) => {
        if (!db || !userId || !appIdToUse) return;

        // Using a custom modal is best, but using window.confirm for simplicity here.
        if (!window.confirm("Are you sure you want to delete this anchor? All history will be lost.")) {
            return;
        }
        
        const anchorRef = doc(db, `artifacts/${appIdToUse}/users/${userId}/anchors`, anchorId);
        try {
            await deleteDoc(anchorRef);
        } catch (e) {
            console.error("Failed to delete Anchor:", e);
            setError(`Failed to delete anchor: ${e.message}`);
        }
    };

    const handleAddAnchor = async (title, MVA) => {
        if (!db || !userId || !appIdToUse) return;

        const collectionRef = collection(db, `artifacts/${appIdToUse}/users/${userId}/anchors`);

        try {
            await addDoc(collectionRef, {
                title: title,
                mva: MVA,
                history: {},
                createdAt: new Date().toISOString()
            });
            setShowAddModal(false);
        } catch (e) {
            console.error("Failed to add Anchor:", e);
            setError(`Failed to create new anchor: ${e.message}`);
        }
    };

    // --- Metrics and Calculations ---
    const getOverallMetrics = useMemo(() => {
        let totalCompleted = 0;
        let totalAttempted = 0;
        let longestStreak = 0;

        if (anchors.length === 0) return { consistency: 0, longestStreak: 0, dailyResults: {} };

        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const dailyResults = {};

        anchors.forEach(anchor => {
            const anchorStreak = calculateStreak(anchor.history || {});
            longestStreak = Math.max(longestStreak, anchorStreak);

            Object.entries(anchor.history || {}).forEach(([date, entry]) => {
                if (new Date(date) >= thirtyDaysAgo) {
                    if (entry.status === 'DONE') {
                        totalCompleted++;
                    }
                    if (entry.status === 'DONE' || entry.status === 'FAILED') {
                        totalAttempted++;
                    }
                    // Group results by day for the Ledger view
                    dailyResults[date] = dailyResults[date] || { done: 0, total: 0 };
                    dailyResults[date].total++;
                    if (entry.status === 'DONE') dailyResults[date].done++;
                }
            });
        });

        const consistency = totalAttempted > 0 ? Math.round((totalCompleted / totalAttempted) * 100) : 0;

        return { consistency, longestStreak, dailyResults };
    }, [anchors, calculateStreak]);

    // --- UI Components ---

    const TabBar = () => (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 flex justify-around p-3 shadow-2xl z-20 max-w-md mx-auto rounded-t-2xl">
            {[
                { name: 'Today', icon: ListTodo, value: 'anchors' },
                { name: 'Ledger', icon: BarChart2, value: 'ledger' },
            ].map(item => (
                <button
                    key={item.value}
                    className={`flex flex-col items-center p-2 rounded-xl transition-all ${tab === item.value ? 'text-indigo-600 font-bold bg-indigo-50' : 'text-gray-500 hover:text-indigo-500'}`}
                    onClick={() => setTab(item.value)}
                >
                    <item.icon className="w-6 h-6" />
                    <span className="text-xs mt-1">{item.name}</span>
                </button>
            ))}
        </div>
    );

    const Header = () => (
        <header className="flex justify-between items-center p-4 pt-8 border-b border-gray-200">
            <h1 className="text-2xl font-black text-indigo-700">Anchor Tracker</h1>
            <div className="flex items-center space-x-3">
                <p className="text-xs text-gray-500 truncate max-w-[80px]">UID: {userId ? userId.substring(0, 5) : 'N/A'}...</p>
                <button
                    onClick={handleSignOut}
                    className="p-2 bg-red-100 text-red-600 rounded-full hover:bg-red-200 transition-colors shadow-md"
                    title="Sign Out"
                >
                    <LogOut className="w-5 h-5" />
                </button>
            </div>
        </header>
    );

    const AnchorCard = ({ anchor }) => {
        const history = anchor.history || {};
        const todayEntry = history[todayKey];
        const isDone = todayEntry?.status === 'DONE';
        const isFailed = todayEntry?.status === 'FAILED';
        const streak = calculateStreak(history);

        const handleFailClick = () => {
            setCurrentAnchorId(anchor.id);
            setShowReasonModal(true);
        };

        return (
            <div className={`mb-4 p-5 rounded-xl shadow-lg transition-all border-l-4 ${isDone ? 'bg-green-50 border-green-500 shadow-green-200/50' : isFailed ? 'bg-red-50 border-red-500 shadow-red-200/50' : 'bg-white border-indigo-200 hover:shadow-xl'}`}>
                <div className="flex justify-between items-start">
                    <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold mb-1 uppercase ${isDone ? 'text-green-600' : isFailed ? 'text-red-600' : 'text-indigo-600'}`}>
                            {isDone ? 'COMPLETED' : isFailed ? 'BROKEN' : 'PENDING'}
                        </p>
                        <h3 className="text-xl font-extrabold text-gray-900 mb-1 leading-snug">{anchor.title}</h3>
                        <p className="text-sm text-gray-500 italic truncate">MVA: {anchor.mva || 'Not set'}</p>
                    </div>
                    <div className="text-right ml-4 flex-shrink-0">
                        <p className="text-3xl font-black text-indigo-700">{streak}</p>
                        <p className="text-xs font-medium text-gray-500 uppercase">Streak</p>
                    </div>
                </div>

                <div className="flex space-x-2 mt-4 border-t border-gray-100 pt-4">
                    <button
                        onClick={() => handleCheckIn(anchor.id, 'DONE')}
                        disabled={isDone || isFailed}
                        className={`flex-1 py-3 px-4 rounded-lg font-bold transition-colors shadow-md ${isDone ? 'bg-green-500 text-white cursor-not-allowed opacity-90' : 'bg-green-100 text-green-700 hover:bg-green-200'}`}
                    >
                        <Check className="w-5 h-5 inline mr-1" /> Done
                    </button>
                    <button
                        onClick={handleFailClick}
                        disabled={isDone || isFailed}
                        className={`flex-1 py-3 px-4 rounded-lg font-bold transition-colors shadow-md ${isFailed ? 'bg-red-500 text-white cursor-not-allowed opacity-90' : 'bg-red-100 text-red-700 hover:bg-red-200'}`}
                    >
                        <X className="w-5 h-5 inline mr-1" /> Fail
                    </button>
                    <button
                        onClick={() => handleDeleteAnchor(anchor.id)}
                        className="p-3 bg-gray-100 text-gray-500 hover:bg-red-100 hover:text-red-500 rounded-lg shadow-md transition-colors"
                        title="Delete Anchor"
                    >
                        <Trash2 className="w-5 h-5" />
                    </button>
                </div>
                {isFailed && (
                    <p className="mt-3 text-sm text-red-600 border-t border-red-200 pt-2 font-medium">
                        Failure Reason: {todayEntry.reason || 'Not recorded'}
                    </p>
                )}
            </div>
        );
    };

    const AnchorsView = () => (
        <div className="p-4 pt-8 pb-20">
            <header className="mb-8">
                <h1 className="text-4xl font-extrabold text-gray-900 tracking-tight">Today's Anchors</h1>
                <p className="text-lg text-indigo-600 font-semibold mt-1">
                    {todayKey} | Consistency: {getOverallMetrics.consistency}%
                </p>
                <p className="text-sm text-gray-500 mt-2">These are your daily non-negotiables. Never a zero day.</p>
            </header>

            {anchors.length > 0 ? (
                anchors.map(anchor => (
                    <AnchorCard key={anchor.id} anchor={anchor} />
                ))
            ) : (
                <div className="text-center p-10 bg-white rounded-xl border-2 border-dashed border-indigo-200 shadow-inner">
                    <h3 className="text-xl font-bold text-gray-700">No Anchors Set Yet</h3>
                    <p className="text-gray-500 mt-2">Start by defining 1-3 critical daily actions.</p>
                    <button
                        onClick={() => setShowAddModal(true)}
                        className="mt-6 inline-flex items-center px-6 py-3 border border-transparent text-base font-bold rounded-xl shadow-lg text-white bg-indigo-600 hover:bg-indigo-700 transition-colors transform hover:scale-[1.02]"
                    >
                        <Plus className="w-5 h-5 mr-2" /> Add Your First Anchor
                    </button>
                </div>
            )}
            
            {/* Floating Add Button for when list is populated */}
            {anchors.length > 0 && (
                <button
                    onClick={() => setShowAddModal(true)}
                    className="fixed bottom-20 right-8 w-14 h-14 bg-indigo-600 text-white rounded-full shadow-2xl flex items-center justify-center hover:bg-indigo-700 transition-all z-10 transform hover:scale-105"
                    title="Add New Anchor"
                >
                    <Plus className="w-6 h-6" />
                </button>
            )}
        </div>
    );

    const LedgerView = () => {
        const { dailyResults, longestStreak } = getOverallMetrics;
        // Get the last 30 unique dates with data, including today
        const allDates = Object.keys(dailyResults);
        const uniqueDates = [...new Set([todayKey, ...allDates])];
        uniqueDates.sort();

        // Map the last 30 dates for display
        const last30Days = uniqueDates.slice(-30);

        return (
            <div className="p-4 pt-8 pb-20">
                <h2 className="text-4xl font-extrabold text-gray-900 mb-6">Discipline Ledger</h2>
                <div className="grid grid-cols-2 gap-4 mb-8">
                    <MetricBox title="30-Day Consistency" value={`${getOverallMetrics.consistency}%`} color="bg-indigo-100" text="text-indigo-800" />
                    <MetricBox title="Longest Streak" value={`${longestStreak} Days`} color="bg-green-100" text="text-green-800" />
                </div>

                <div className="bg-white p-5 rounded-xl shadow-lg">
                    <h3 className="text-xl font-bold text-gray-800 mb-4 border-b pb-2">30-Day Completion Map</h3>
                    <p className="text-sm text-gray-500 mb-4">Each block represents a day's average completion rate.</p>
                    <div className="grid grid-cols-7 gap-1">
                        {/* Render placeholder blocks if less than 30 days are tracked, to fill the grid nicely */}
                        {[...Array(30 - last30Days.length)].map((_, index) => (
                            <div key={`empty-${index}`} className="w-full h-8 rounded-sm bg-gray-100/50"></div>
                        ))}

                        {/* Render tracked days */}
                        {last30Days.map((date, index) => {
                            const data = dailyResults[date];
                            const completionRate = data ? (data.done / data.total) : 0;
                            let color = 'bg-gray-200'; // Default: Tracked day with no success

                            if (data) {
                                if (completionRate === 1) color = 'bg-green-600';
                                else if (completionRate >= 0.75) color = 'bg-lime-500';
                                else if (completionRate >= 0.5) color = 'bg-yellow-500';
                                else if (completionRate > 0) color = 'bg-orange-500';
                                else color = 'bg-red-500'; // 0% success
                            }
                            return (
                                <div key={date} 
                                    className={`w-full h-8 rounded-sm transition-colors shadow-sm ${color} ${index % 7 === 0 ? 'mt-2' : ''}`}
                                    title={`${date}: ${data ? `${data.done}/${data.total} completed` : 'No entry'}`}
                                ></div>
                            );
                        })}
                    </div>
                    <div className="flex justify-between text-xs mt-3 text-gray-500">
                        <span>Less (0%)</span>
                        <span>More (100%)</span>
                    </div>
                </div>
            </div>
        );
    };
    
    const MetricBox = ({ title, value, color, text }) => (
        <div className={`p-4 rounded-xl shadow-md ${color}`}>
            <p className="text-sm font-medium text-gray-600">{title}</p>
            <p className={`text-2xl font-black ${text} mt-1`}>{value}</p>
        </div>
    );

    const Modal = ({ children, title, onClose }) => (
        <div className="fixed inset-0 bg-black bg-opacity-60 z-30 flex items-center justify-center p-4">
            <div className="bg-white p-6 rounded-xl shadow-2xl w-full max-w-sm transform transition-all">
                <div className="flex justify-between items-center mb-4 border-b pb-2">
                    <h3 className="text-xl font-bold text-gray-800">{title}</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
                        <X className="w-6 h-6" />
                    </button>
                </div>
                {children}
            </div>
        </div>
    );

    const AddAnchorModal = () => {
        const [title, setTitle] = useState('');
        const [mva, setMva] = useState('');

        const handleSubmit = (e) => {
            e.preventDefault();
            if (title.trim()) {
                handleAddAnchor(title.trim(), mva.trim());
            }
        };

        if (!showAddModal) return null;

        return (
            <Modal title="Add New Anchor" onClose={() => setShowAddModal(false)}>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Anchor Title (The Big Goal)</label>
                        <input
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            required
                            placeholder="e.g., Read for 30 Minutes"
                            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Minimum Viable Action (MVA)</label>
                        <input
                            type="text"
                            value={mva}
                            onChange={(e) => setMva(e.target.value)}
                            placeholder="e.g., Read 1 page"
                            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                        />
                         <p className="text-xs text-gray-400 mt-1">The smallest task to avoid a zero day.</p>
                    </div>
                    <button
                        type="submit"
                        className="w-full py-2 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
                    >
                        Create Anchor
                    </button>
                </form>
            </Modal>
        );
    };

    const FailureReasonModal = () => {
        if (!showReasonModal) return null;

        return (
            <Modal title="System Breakdown" onClose={() => setShowReasonModal(false)}>
                <p className="text-sm text-gray-600 mb-4">Acknowledge the system failure that occurred to track your weakness.</p>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-2">
                    {FAILURE_REASONS.map(reason => (
                        <button
                            key={reason}
                            onClick={() => handleCheckIn(currentAnchorId, 'FAILED', reason)}
                            className="w-full text-left p-3 border border-red-200 rounded-lg bg-red-50 hover:bg-red-100 transition-colors text-red-700 text-sm font-medium shadow-sm"
                        >
                            {reason}
                        </button>
                    ))}
                </div>
            </Modal>
        );
    };

    const AuthScreen = () => {
        const [mode, setMode] = useState('login'); // 'login' or 'signup'
        const [email, setEmail] = useState('');
        const [password, setPassword] = useState('');
        const [authError, setAuthError] = useState('');
        const [isSubmitting, setIsSubmitting] = useState(false);

        // Function to validate password complexity
        const validatePassword = (pwd) => {
            if (pwd.length < 6) {
                return "Password must be at least 6 characters long.";
            }
            if (!/[A-Z]/.test(pwd)) {
                return "Password must contain at least one capital letter (A-Z).";
            }
            if (!/[0-9]/.test(pwd)) {
                return "Password must contain at least one number (0-9).";
            }
            // Check for special characters: !, @, £, $, %
            if (!/[!@£$%]/.test(pwd)) {
                return "Password must contain at least one special character: ! @ £ $ %";
            }
            return null; // Password is valid
        };

        const handleSubmit = async (e) => {
            e.preventDefault();
            if (!authInstance || !email || !password) return;

            setAuthError('');
            setIsSubmitting(true);

            if (mode === 'signup') {
                const validationError = validatePassword(password);
                if (validationError) {
                    setAuthError(validationError);
                    setIsSubmitting(false);
                    return;
                }
            }

            try {
                if (mode === 'signup') {
                    await createUserWithEmailAndPassword(authInstance, email, password);
                } else {
                    await signInWithEmailAndPassword(authInstance, email, password);
                }
                // The onAuthStateChanged listener will automatically update userId on success
            } catch (e) {
                console.error("Authentication error:", e);
                setAuthError(e.message.replace('Firebase: ', ''));
            } finally {
                setIsSubmitting(false);
            }
        };

        return (
            <div className="flex items-center justify-center min-h-screen bg-gray-50 p-4">
                <div className="w-full max-w-sm bg-white p-8 rounded-2xl shadow-2xl border border-indigo-100">
                    <h1 className="text-4xl font-black text-indigo-700 text-center mb-2">Anchor Tracker</h1>
                    <p className="text-center text-gray-500 mb-8">
                        {mode === 'login' ? 'Sign in to track your discipline.' : 'Create your account.'}
                    </p>
                    
                    {authError && (
                        <div className="mb-4 p-3 bg-red-100 text-red-700 text-sm rounded-lg border border-red-300">
                            {authError}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div>
                            <label className="block text-sm font-medium text-gray-700" htmlFor="email">Email Address</label>
                            <input
                                id="email"
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                className="mt-1 block w-full px-4 py-3 border border-gray-300 rounded-xl shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                                placeholder="name@example.com"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700" htmlFor="password">Password</label>
                            <input
                                id="password"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                minLength={6}
                                className="mt-1 block w-full px-4 py-3 border border-gray-300 rounded-xl shadow-sm focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                                placeholder="Minimum 6 characters"
                            />
                            {mode === 'signup' && (
                                <p className="text-xs text-gray-500 mt-1">
                                    Must include: 6+ chars, 1 capital, 1 number, 1 special character (!@£$%).
                                </p>
                            )}
                        </div>
                        
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full flex justify-center py-3 px-4 border border-transparent rounded-xl shadow-md text-base font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors disabled:opacity-50"
                        >
                            {isSubmitting ? 'Processing...' : mode === 'login' ? 'Log In' : 'Sign Up'}
                        </button>
                    </form>

                    <p className="mt-6 text-center text-sm">
                        {mode === 'login' ? "Don't have an account?" : "Already have an account?"}
                        <button
                            type="button"
                            onClick={() => {
                                setMode(mode === 'login' ? 'signup' : 'login');
                                setAuthError('');
                            }}
                            className="ml-1 font-semibold text-indigo-600 hover:text-indigo-800 transition-colors"
                        >
                            {mode === 'login' ? 'Sign Up' : 'Log In'}
                        </button>
                    </p>
                </div>
            </div>
        );
    };

    // --- Main Render Logic ---

    if (loading) {
        return (
            <div className="flex items-center justify-center h-screen bg-gray-50 font-sans">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-4 border-indigo-600 mx-auto"></div>
                    <p className="mt-4 text-gray-600 font-medium">Authenticating & Loading Data...</p>
                    <p className="text-xs text-gray-400 mt-2">App ID: {appIdToUse}</p>
                </div>
            </div>
        );
    }
    
    // Show Auth Screen if not loading and no user ID
    if (!userId) {
        return <AuthScreen />;
    }

    if (error) {
        return (
            <div className="p-6 bg-red-100 text-red-800 rounded-xl m-4 border-l-4 border-red-500 shadow-lg font-sans max-w-md mx-auto">
                <h3 className="font-bold text-lg mb-2">Error Initializing App</h3>
                <p className="text-sm mt-2">{error}</p>
                <p className="text-xs mt-3 bg-red-50 p-2 rounded">
                    **Action Required:** Please ensure your Firebase Security Rule for user data is:
                    <code className="block font-mono text-xs mt-1 p-1 bg-red-200 rounded break-all">
                        match /artifacts/&#123;appId&#125;/users/&#123;userId&#125;/&#123;documents=**&#125; &#123; allow read, write: if request.auth != null && request.auth.uid == userId; &#125;
                    </code>
                </p>
                <p className="text-xs mt-3 text-gray-600">User ID being used: <span className="font-mono">{userId}</span></p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-50 font-sans">
            <script src="https://cdn.tailwindcss.com"></script>
            <style>
                {`
                    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap');
                    body { font-family: 'Inter', sans-serif; }
                `}
            </style>

            <div className="max-w-md mx-auto min-h-screen relative">
                <Header />
                <main className="pb-24">
                    {tab === 'anchors' && <AnchorsView />}
                    {tab === 'ledger' && <LedgerView />}
                </main>
            </div>

            <TabBar />
            <AddAnchorModal />
            <FailureReasonModal />
        </div>
    );
}
