import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged, signOut } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, onSnapshot, collection, query, where, addDoc, serverTimestamp } from 'firebase/firestore';
import { getStorage, ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import {
    Home as HomeIcon,
    MessageCircle as MessageIcon,
    Settings as SettingsIcon,
    Plus as PlusIcon,
    Search as SearchIcon,
    User as UserIcon,
    Send as SendIcon,
    Image as ImageIcon,
    LogOut as LogOutIcon,
    Trash2 as TrashIcon,
    Mic as MicIcon,
} from 'lucide-react';

const firebaseConfig = {
    apiKey: "AIzaSyB2iiQsrQbIbYD5La68PiHLKhR_k_i7zdA",
    authDomain: "chat-app-ca6ee.firebaseapp.com",
    projectId: "chat-app-ca6ee",
    storageBucket: "chat-app-ca6ee.firebasestorage.app",
    messagingSenderId: "332676015474",
    appId: "1:332676015474:web:f16e36724e2094a3ffa9eb",
    measurementId: "G-RBQWK7N08M"
};

const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const storage = getStorage(firebaseApp);

function App() {
    // State variables for application state management
    const [userId, setUserId] = useState(null);
    const [currentPage, setCurrentPage] = useState('home');
    const [friends, setFriends] = useState([]);
    const [users, setUsers] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedFriend, setSelectedFriend] = useState(null);
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [showFriendModal, setShowFriendModal] = useState(false);
    const [showProfileModal, setShowProfileModal] = useState(false);
    const [userName, setUserName] = useState('');
    const [userProfileImage, setUserProfileImage] = useState(null);
    const [isOnline, setIsOnline] = useState(false);
    const [profileEditName, setProfileEditName] = useState('');
    const [profileEditImage, setProfileEditImage] = useState(null);

    // References for scrolling and file inputs
    const messagesEndRef = useRef(null);
    const fileInputRef = useRef(null);
    const profileImageInputRef = useRef(null);

    // Effect for Firebase authentication and user data fetching
    useEffect(() => {
        // Sign in anonymously or with custom token
        const authenticate = async () => {
            try {
                if (initialAuthToken) {
                    await signInWithCustomToken(auth, initialAuthToken);
                } else {
                    await signInAnonymously(auth);
                }
            } catch (error) {
                console.error("Firebase auth error:", error);
            }
        };

        // Listen for authentication state changes
        const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
            if (user) {
                setUserId(user.uid);
                await initializeUserData(user.uid);
                setIsOnline(true);
            } else {
                setUserId(null);
                setIsOnline(false);
            }
        });

        authenticate();
        return () => unsubscribeAuth();
    }, []);

    // Effect to listen for friend updates
    useEffect(() => {
        if (!userId) return;

        const friendsRef = doc(db, 'artifacts', appId, 'users', userId);
        const unsubscribe = onSnapshot(friendsRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data();
                if (data.friends) {
                    setFriends(data.friends);
                }
            }
        });

        return () => unsubscribe();
    }, [userId]);

    // Effect to listen for user list updates for search
    useEffect(() => {
        if (!userId) return;

        const usersQuery = collection(db, 'artifacts', appId, 'users');
        const unsubscribe = onSnapshot(usersQuery, (snapshot) => {
            const userList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setUsers(userList);
        });

        return () => unsubscribe();
    }, [userId]);

    // Effect to listen for messages in a selected conversation
    useEffect(() => {
        if (!userId || !selectedFriend) {
            setMessages([]);
            return;
        }

        const chatId = getChatId(userId, selectedFriend.id);
        const messagesRef = collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatId, 'messages');
        const unsubscribe = onSnapshot(messagesRef, (snapshot) => {
            const msgs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            setMessages(msgs.sort((a, b) => (a.timestamp?.toMillis() || 0) - (b.timestamp?.toMillis() || 0)));
        });

        return () => unsubscribe();
    }, [userId, selectedFriend]);

    // Effect to scroll to the bottom of the message list
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    // Function to get or create user data
    const initializeUserData = async (uid) => {
        const userRef = doc(db, 'artifacts', appId, 'users', uid);
        const userDoc = await getDoc(userRef);

        if (!userDoc.exists()) {
            await setDoc(userRef, {
                username: `User-${Math.random().toString(36).substring(2, 9)}`,
                profileImage: "https://placehold.co/150x150/667EEA/ffffff?text=U",
                friends: [],
                createdAt: serverTimestamp(),
            });
        }
    };

    // Function to handle adding a new friend
    const handleAddFriend = async (friendId) => {
        if (!userId || userId === friendId) return;

        const userRef = doc(db, 'artifacts', appId, 'users', userId);
        const userDoc = await getDoc(userRef);
        const userData = userDoc.data();
        const currentFriends = userData.friends || [];

        if (currentFriends.some(f => f.id === friendId)) {
            console.log("Friend already added.");
            return;
        }

        const friendDoc = await getDoc(doc(db, 'artifacts', appId, 'users', friendId));
        if (friendDoc.exists()) {
            const friendData = friendDoc.data();
            const newFriend = {
                id: friendDoc.id,
                username: friendData.username,
                profileImage: friendData.profileImage
            };
            const updatedFriends = [...currentFriends, newFriend];
            await setDoc(userRef, { friends: updatedFriends }, { merge: true });
        }
    };

    // Function to handle removing a friend
    const handleRemoveFriend = async (friendId) => {
        if (!userId) return;

        const userRef = doc(db, 'artifacts', appId, 'users', userId);
        const userDoc = await getDoc(userRef);
        const userData = userDoc.data();
        const currentFriends = userData.friends || [];

        const updatedFriends = currentFriends.filter(f => f.id !== friendId);
        await setDoc(userRef, { friends: updatedFriends }, { merge: true });

        if (selectedFriend && selectedFriend.id === friendId) {
            setSelectedFriend(null);
        }
    };

    // Function to get a unique chat ID for a conversation
    const getChatId = (user1, user2) => {
        return user1 < user2 ? `${user1}_${user2}` : `${user2}_${user1}`;
    };

    // Function to send a message
    const handleSendMessage = async (e) => {
        e.preventDefault();
        if (newMessage.trim() === '' || !userId || !selectedFriend) return;

        const chatId = getChatId(userId, selectedFriend.id);
        const messagesRef = collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatId, 'messages');
        
        await addDoc(messagesRef, {
            senderId: userId,
            text: newMessage,
            timestamp: serverTimestamp(),
            type: 'text'
        });

        setNewMessage('');
    };

    // Function to upload and send an image
    const handleImageUpload = async (file) => {
        if (!file || !userId || !selectedFriend) return;

        const chatId = getChatId(userId, selectedFriend.id);
        const messagesRef = collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatId, 'messages');
        const storageRef = ref(storage, `chat_images/${chatId}/${file.name}_${Date.now()}`);

        const uploadTask = uploadBytesResumable(storageRef, file);

        uploadTask.on('state_changed',
            (snapshot) => {
                // You could add a progress indicator here
            },
            (error) => {
                console.error("Image upload error:", error);
            },
            () => {
                getDownloadURL(uploadTask.snapshot.ref).then(async (downloadURL) => {
                    await addDoc(messagesRef, {
                        senderId: userId,
                        imageUrl: downloadURL,
                        timestamp: serverTimestamp(),
                        type: 'image'
                    });
                });
            }
        );
    };

    // Function to handle profile updates
    const handleUpdateProfile = async (e) => {
        e.preventDefault();
        if (!userId) return;

        const userRef = doc(db, 'artifacts', appId, 'users', userId);
        const updatedData = {};

        if (profileEditName) {
            updatedData.username = profileEditName;
        }

        if (profileEditImage) {
            const storageRef = ref(storage, `profile_images/${userId}/${profileEditImage.name}`);
            const uploadTask = uploadBytesResumable(storageRef, profileEditImage);

            uploadTask.on('state_changed',
                (snapshot) => {},
                (error) => {
                    console.error("Profile image upload error:", error);
                },
                () => {
                    getDownloadURL(uploadTask.snapshot.ref).then(async (downloadURL) => {
                        updatedData.profileImage = downloadURL;
                        await setDoc(userRef, updatedData, { merge: true });
                        setShowProfileModal(false);
                    });
                }
            );
        } else if (Object.keys(updatedData).length > 0) {
            await setDoc(userRef, updatedData, { merge: true });
            setShowProfileModal(false);
        }
    };
    
    // Function to handle logout
    const handleLogout = async () => {
        try {
            await signOut(auth);
            // Optionally, you can redirect the user or clear local state
            setUserId(null);
            setIsOnline(false);
            setSelectedFriend(null);
            setCurrentPage('home');
        } catch (error) {
            console.error("Logout error:", error);
        }
    };


    // Helper function to render messages
    const renderMessage = (msg) => {
        const isUser = msg.senderId === userId;
        const friend = selectedFriend;
        const userDetails = users.find(u => u.id === msg.senderId) || {};

        return (
            <div key={msg.id} className={`flex items-end space-x-2 my-2 ${isUser ? 'justify-end' : ''}`}>
                {!isUser && (
                    <div className="flex-shrink-0">
                        <img src={friend?.profileImage || 'https://placehold.co/150x150/34D399/ffffff?text=F'} className="w-8 h-8 rounded-full" alt="Profile" />
                    </div>
                )}
                <div className={`p-3 rounded-xl max-w-[75%] ${isUser ? 'bg-indigo-500 text-white rounded-br-none' : 'bg-gray-200 text-gray-800 rounded-bl-none'}`}>
                    {msg.type === 'text' && <p className="break-words">{msg.text}</p>}
                    {msg.type === 'image' && <img src={msg.imageUrl} alt="chat" className="rounded-lg max-h-64 object-cover" />}
                </div>
                {isUser && (
                    <div className="flex-shrink-0">
                        <img src={userDetails.profileImage || 'https://placehold.co/150x150/667EEA/ffffff?text=U'} className="w-8 h-8 rounded-full" alt="Profile" />
                    </div>
                )}
            </div>
        );
    };

    // Filtering users for the search functionality
    const filteredUsers = users.filter(user =>
        user.username?.toLowerCase().includes(searchQuery.toLowerCase()) && user.id !== userId
    );

    // Main application UI
    return (
        <div className="flex flex-col h-screen antialiased text-gray-900 bg-gray-100 font-sans">
            {/* Header */}
            <header className="flex items-center justify-between p-4 bg-white shadow-sm border-b border-gray-200">
                <div className="flex items-center space-x-3">
                    <MessageIcon className="h-6 w-6 text-indigo-500" />
                    <h1 className="text-xl font-bold text-gray-800">Chat App</h1>
                </div>
                <div className="flex items-center space-x-4">
                    <span className={`h-3 w-3 rounded-full ${isOnline ? 'bg-green-500' : 'bg-gray-400'}`}></span>
                    <button onClick={() => setShowProfileModal(true)} className="flex items-center space-x-2 text-gray-600 hover:text-indigo-500 transition-colors">
                        <UserIcon className="h-5 w-5" />
                        <span className="hidden sm:inline">Profile</span>
                    </button>
                    <button onClick={handleLogout} className="flex items-center space-x-2 text-gray-600 hover:text-indigo-500 transition-colors">
                        <LogOutIcon className="h-5 w-5" />
                        <span className="hidden sm:inline">Logout</span>
                    </button>
                </div>
            </header>
            
            <div className="flex flex-1 overflow-hidden">
                {/* Sidebar Navigation */}
                <aside className="w-16 sm:w-64 bg-white border-r border-gray-200 p-4 flex flex-col justify-between">
                    <nav>
                        <button
                            onClick={() => setCurrentPage('home')}
                            className={`flex items-center w-full px-4 py-3 rounded-lg transition-colors duration-200 ${currentPage === 'home' ? 'bg-indigo-500 text-white' : 'text-gray-600 hover:bg-gray-100 hover:text-indigo-500'}`}
                        >
                            <HomeIcon className="h-6 w-6" />
                            <span className="hidden sm:ml-4 sm:block font-medium">Accueil</span>
                        </button>
                        <button
                            onClick={() => setCurrentPage('chat')}
                            className={`flex items-center w-full mt-2 px-4 py-3 rounded-lg transition-colors duration-200 ${currentPage === 'chat' ? 'bg-indigo-500 text-white' : 'text-gray-600 hover:bg-gray-100 hover:text-indigo-500'}`}
                        >
                            <MessageIcon className="h-6 w-6" />
                            <span className="hidden sm:ml-4 sm:block font-medium">Chat</span>
                        </button>
                        <button
                            onClick={() => setCurrentPage('settings')}
                            className={`flex items-center w-full mt-2 px-4 py-3 rounded-lg transition-colors duration-200 ${currentPage === 'settings' ? 'bg-indigo-500 text-white' : 'text-gray-600 hover:bg-gray-100 hover:text-indigo-500'}`}
                        >
                            <SettingsIcon className="h-6 w-6" />
                            <span className="hidden sm:ml-4 sm:block font-medium">Paramètres</span>
                        </button>
                    </nav>
                </aside>

                {/* Main Content Area */}
                <main className="flex-1 flex flex-col overflow-hidden">
                    {/* Home Page */}
                    {currentPage === 'home' && (
                        <div className="flex-1 p-6 overflow-y-auto bg-gray-50 flex flex-col items-center justify-center">
                            <div className="text-center">
                                <h2 className="text-3xl font-extrabold text-gray-900 mb-4">Bienvenue sur votre Chat App!</h2>
                                <p className="text-gray-600 max-w-md mx-auto">
                                    Démarrez une conversation en sélectionnant un ami ou en ajoutant un nouvel utilisateur depuis la page de chat.
                                </p>
                                <button
                                    onClick={() => setCurrentPage('chat')}
                                    className="mt-6 px-6 py-3 bg-indigo-500 text-white rounded-lg shadow-md hover:bg-indigo-600 transition-colors duration-200"
                                >
                                    Commencer à chatter
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Chat Page */}
                    {currentPage === 'chat' && (
                        <div className="flex flex-1 overflow-hidden">
                            {/* Friends List (Left Panel) */}
                            <div className="w-1/3 min-w-[250px] max-w-[350px] bg-white border-r border-gray-200 overflow-y-auto flex flex-col">
                                <div className="p-4 flex items-center justify-between">
                                    <h2 className="text-xl font-bold">Mes amis</h2>
                                    <button onClick={() => setShowFriendModal(true)} className="p-2 bg-indigo-500 text-white rounded-full shadow-md hover:bg-indigo-600 transition-colors duration-200">
                                        <PlusIcon className="w-5 h-5" />
                                    </button>
                                </div>
                                
                                <div className="flex-1 overflow-y-auto">
                                    {friends.map((friend) => (
                                        <div
                                            key={friend.id}
                                            onClick={() => setSelectedFriend(friend)}
                                            className={`flex items-center p-4 cursor-pointer hover:bg-gray-100 transition-colors duration-200 ${selectedFriend?.id === friend.id ? 'bg-indigo-100 border-l-4 border-indigo-500' : 'border-l-4 border-transparent'}`}
                                        >
                                            <img src={friend.profileImage} className="w-10 h-10 rounded-full object-cover mr-4" alt="Profil" />
                                            <span className="font-semibold text-gray-800 flex-1">{friend.username}</span>
                                            <button onClick={(e) => { e.stopPropagation(); handleRemoveFriend(friend.id); }} className="p-1 text-gray-400 hover:text-red-500 transition-colors">
                                                <TrashIcon className="w-4 h-4" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            
                            {/* Chat Window (Right Panel) */}
                            <div className="flex-1 flex flex-col bg-gray-50">
                                {selectedFriend ? (
                                    <>
                                        <header className="p-4 bg-white border-b border-gray-200 flex items-center shadow-sm">
                                            <img src={selectedFriend.profileImage} className="w-10 h-10 rounded-full object-cover mr-4" alt="Profil de l'ami" />
                                            <h3 className="text-lg font-bold text-gray-800">{selectedFriend.username}</h3>
                                        </header>
                                        
                                        <div className="flex-1 p-4 overflow-y-auto space-y-4">
                                            {messages.map(renderMessage)}
                                            <div ref={messagesEndRef} />
                                        </div>
                                        
                                        <footer className="p-4 bg-white border-t border-gray-200">
                                            <form onSubmit={handleSendMessage} className="flex items-center space-x-2">
                                                <input
                                                    type="text"
                                                    value={newMessage}
                                                    onChange={(e) => setNewMessage(e.target.value)}
                                                    placeholder="Écrivez un message..."
                                                    className="flex-1 p-3 rounded-full border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => fileInputRef.current.click()}
                                                    className="p-3 bg-gray-200 text-gray-600 rounded-full hover:bg-gray-300 transition-colors duration-200"
                                                    aria-label="Upload Image"
                                                >
                                                    <ImageIcon className="w-6 h-6" />
                                                </button>
                                                <input
                                                    type="file"
                                                    ref={fileInputRef}
                                                    onChange={(e) => handleImageUpload(e.target.files[0])}
                                                    className="hidden"
                                                    accept="image/*"
                                                />
                                                <button
                                                    type="submit"
                                                    className="p-3 bg-indigo-500 text-white rounded-full hover:bg-indigo-600 transition-colors duration-200"
                                                    aria-label="Send Message"
                                                >
                                                    <SendIcon className="w-6 h-6" />
                                                </button>
                                            </form>
                                        </footer>
                                    </>
                                ) : (
                                    <div className="flex-1 flex items-center justify-center p-6 text-center text-gray-500">
                                        <p>Sélectionnez un ami pour commencer la conversation.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                    
                    {/* Settings Page */}
                    {currentPage === 'settings' && (
                        <div className="flex-1 p-6 overflow-y-auto bg-gray-50">
                            <h2 className="text-2xl font-bold mb-6">Paramètres</h2>
                            <div className="bg-white p-6 rounded-xl shadow-md">
                                <p className="text-gray-700">Page de paramètres en construction...</p>
                            </div>
                        </div>
                    )}
                </main>
            </div>
            
            {/* Modal for adding friends */}
            {showFriendModal && (
                <div className="fixed inset-0 bg-gray-600 bg-opacity-50 flex items-center justify-center p-4">
                    <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-md">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-xl font-bold">Ajouter un ami</h3>
                            <button onClick={() => setShowFriendModal(false)} className="text-gray-500 hover:text-gray-800">&times;</button>
                        </div>
                        <div className="mb-4">
                            <div className="relative">
                                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Rechercher des utilisateurs par nom..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full pl-10 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                        <div className="max-h-60 overflow-y-auto">
                            {searchQuery.length > 0 && filteredUsers.length > 0 ? (
                                filteredUsers.map(user => (
                                    <div key={user.id} className="flex items-center justify-between p-3 border-b last:border-b-0">
                                        <div className="flex items-center">
                                            <img src={user.profileImage} className="w-8 h-8 rounded-full mr-3" alt="Profil" />
                                            <span className="font-medium">{user.username}</span>
                                        </div>
                                        <button onClick={() => handleAddFriend(user.id)} className="px-4 py-2 bg-indigo-500 text-white rounded-lg hover:bg-indigo-600">
                                            Ajouter
                                        </button>
                                    </div>
                                ))
                            ) : (
                                <p className="text-gray-500 text-center">Recherchez un utilisateur...</p>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Modal for user profile */}
            {showProfileModal && (
                <div className="fixed inset-0 bg-gray-600 bg-opacity-50 flex items-center justify-center p-4">
                    <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-md">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-xl font-bold">Profil utilisateur</h3>
                            <button onClick={() => setShowProfileModal(false)} className="text-gray-500 hover:text-gray-800">&times;</button>
                        </div>
                        <form onSubmit={handleUpdateProfile}>
                            <div className="flex flex-col items-center mb-4">
                                <img src={userProfileImage || 'https://placehold.co/150x150/667EEA/ffffff?text=U'} className="w-24 h-24 rounded-full object-cover mb-4" alt="Profil" />
                                <button
                                    type="button"
                                    onClick={() => profileImageInputRef.current.click()}
                                    className="text-indigo-500 hover:underline"
                                >
                                    Changer l'image
                                </button>
                                <input
                                    type="file"
                                    ref={profileImageInputRef}
                                    onChange={(e) => setProfileEditImage(e.target.files[0])}
                                    className="hidden"
                                    accept="image/*"
                                />
                            </div>
                            <div className="mb-4">
                                <label className="block text-gray-700 font-bold mb-2">Nom d'utilisateur</label>
                                <input
                                    type="text"
                                    value={profileEditName}
                                    onChange={(e) => setProfileEditName(e.target.value)}
                                    placeholder="Nouveau nom d'utilisateur"
                                    className="w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <div className="flex justify-end space-x-2">
                                <button type="button" onClick={() => setShowProfileModal(false)} className="px-4 py-2 bg-gray-300 text-gray-800 rounded-lg hover:bg-gray-400">
                                    Annuler
                                </button>
                                <button type="submit" className="px-4 py-2 bg-indigo-500 text-white rounded-lg hover:bg-indigo-600">
                                    Enregistrer
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default App;
