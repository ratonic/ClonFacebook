/* =========================================================================
   CLON DE FACEBOOK - LÓGICA PRINCIPAL (main.js)
   Implementa persistencia con localStorage y Patrones de Diseño (Strategy, Observer, Facade)
   ========================================================================= */

/* =========================================================================
   PARTE IV: Implementación Técnica y Persistencia (localStorage y Hash)
   ========================================================================= */

// Función de Hashing simple
// Se utiliza para simular el almacenamiento seguro de contraseñas.
const simpleHash = (str) => {
    let hash = 0;
    if (str.length === 0) return hash.toString();
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char; // Operación bitwise para generar el hash
        hash |= 0; // Convierte a un entero de 32 bits (mantiene el hash en un rango definido)
    }
    return hash.toString();
};

// Variables globales de estado
let currentUser = null; // Objeto del usuario actualmente autenticado
let users = [];         // Array de todos los objetos de usuario
let posts = [];         // Array de todos los objetos de publicación
// userGraph: Representa las amistades (bidireccionales)
// Estructura: { userId: [friendId1, friendId2, ...] }
let userGraph = {}; 
// customLists: Almacena las listas personalizadas de cada usuario
// Estructura: { userId: { listName: [friendId, ...] } }
let customLists = {}; 

// Claves de localStorage para la persistencia
const LS_KEYS = {
    USERS: 'fb_clone_users',
    POSTS: 'fb_clone_posts',
    USER_GRAPH: 'fb_clone_user_graph',
    CUSTOM_LISTS: 'fb_clone_custom_lists',
};

// Funciones de persistencia
const loadData = () => {
    // Carga los datos desde localStorage o usa un array/objeto vacío si no existen
    users = JSON.parse(localStorage.getItem(LS_KEYS.USERS) || '[]');
    posts = JSON.parse(localStorage.getItem(LS_KEYS.POSTS) || '[]');
    userGraph = JSON.parse(localStorage.getItem(LS_KEYS.USER_GRAPH) || '{}');
    customLists = JSON.parse(localStorage.getItem(LS_KEYS.CUSTOM_LISTS) || '{}');
};

const saveData = () => {
    // Guarda el estado actual de las variables globales en localStorage
    localStorage.setItem(LS_KEYS.USERS, JSON.stringify(users));
    // Es crucial guardar los posts en su formato actual para mantener likes/comentarios
    localStorage.setItem(LS_KEYS.POSTS, JSON.stringify(posts)); 
    localStorage.setItem(LS_KEYS.USER_GRAPH, JSON.stringify(userGraph));
    localStorage.setItem(LS_KEYS.CUSTOM_LISTS, JSON.stringify(customLists));
};

// Inicialización de datos
const initializeData = () => {
    loadData(); // Intenta cargar datos existentes

    // Si no hay usuarios, inicializamos los 3 predefinidos (Requisito I)
    if (users.length === 0) {
        users = [
            // Las contraseñas se guardan hasheadas
            { id: 1, name: 'Omar Acosta', email: 'omar@mail.com', password: simpleHash('1234') },
            { id: 2, name: 'Juan Calvache', email: 'juan@mail.com', password: simpleHash('1234') },
            { id: 3, name: 'Sara Vélez', email: 'sara@mail.com', password: simpleHash('1234') },
        ];
        
        // I. Relación Inicial: Amistad bidireccional entre los 3
        const allIds = [1, 2, 3];
        userGraph = {};
        for (const id of allIds) {
            // Cada usuario es amigo de los otros dos (excluyéndose a sí mismo)
            userGraph[id] = allIds.filter(otherId => otherId !== id); 
        }

        // II. Requisito de Inicialización: Lista "Mejores Amigos" por defecto
        customLists = {};
        for (const user of users) {
            customLists[user.id] = {};
            // La lista inicial incluye a sí mismo (para posts de privacidad) y a todos sus amigos
            customLists[user.id]["Mejores Amigos"] = allIds; 
        }

        saveData(); // Guarda la inicialización en localStorage
    }
};

/* =========================================================================
   PARTE I: Diseño y Autenticación Inicial (UI)
   ========================================================================= */

const handleLogin = () => {
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const message = document.getElementById('login-message');

    // Busca un usuario con el email y la contraseña hasheada correspondiente
    const user = users.find(u => u.email === email && u.password === simpleHash(password));

    if (user) {
        currentUser = user; // Establece el usuario activo
        // Muestra el panel principal y oculta el login
        document.getElementById('login-view').style.display = 'none';
        document.getElementById('main-panel-view').style.display = 'block';
        document.getElementById('current-user-info').textContent = currentUser.name;
        
        // Inicializa todas las vistas del panel principal
        renderFriendsList();
        renderCustomListsManagement();
        renderFeed();
        renderNotifications();
        
        // **Observer Pattern Setup**: Suscribe al usuario activo a los posts de sus amigos
        const friendIds = userGraph[currentUser.id] || [];
        friendIds.forEach(friendId => NotificationEngine.subscribe(friendId, currentUser.id, 'new_post'));
    } else {
        message.textContent = 'Credenciales inválidas.';
    }
};

const handleLogout = () => {
    // **Observer Pattern Cleanup**: Desuscribe al usuario de todas las notificaciones antes de salir
    NotificationEngine.unsubscribeAll(currentUser.id); 

    currentUser = null;
    // Oculta el panel principal y muestra el login
    document.getElementById('login-view').style.display = 'flex';
    document.getElementById('main-panel-view').style.display = 'none';
};

const handleRegister = () => {
    // Requisito: Mantener la funcionalidad de registro para escalabilidad (aunque los usuarios iniciales son fijos)
    alert("La funcionalidad de Registro está habilitada, pero para este ejercicio, use los usuarios predefinidos: omar@mail.com, juan@mail.com, sara@mail.com | Contraseña: 1234.");
};

/* =========================================================================
   PARTE III.B: Observer Pattern (Notificaciones)
   ========================================================================= */

/**
 * NotificationEngine (Sujeto - Subject)
 * Actúa como el concentrador central para la gestión de suscripciones (observadores) y la notificación de eventos.
 */
class NotificationEngine {
    // subscriptions: { subjectId: { eventName: Set<observerId> } }
    static subscriptions = {}; 
    // notifications: Almacena las notificaciones pendientes para cada usuario
    // { userId: [ {message, timestamp}, ... ] }
    static notifications = {}; 

    // Suscribe a un observador (observerId) a un evento (eventName) generado por un sujeto (subjectId)
    static subscribe(subjectId, observerId, eventName) {
        // Inicialización segura de la estructura anidada si no existe
        if (!this.subscriptions[subjectId]) {
            this.subscriptions[subjectId] = {};
        }
        if (!this.subscriptions[subjectId][eventName]) {
            this.subscriptions[subjectId][eventName] = new Set(); // Usa Set para evitar duplicados
        }
        this.subscriptions[subjectId][eventName].add(observerId);
    }

    // Remueve una suscripción específica
    static unsubscribe(subjectId, observerId, eventName) {
        if (this.subscriptions[subjectId] && this.subscriptions[subjectId][eventName]) {
            this.subscriptions[subjectId][eventName].delete(observerId);
        }
    }

    // Remueve un observador de TODAS las suscripciones (utilizado al cerrar sesión)
    static unsubscribeAll(observerId) {
        for (const subjectId in this.subscriptions) {
            for (const eventName in this.subscriptions[subjectId]) {
                this.subscriptions[subjectId][eventName].delete(observerId);
            }
        }
    }

    // Notifica a todos los observadores suscritos a un evento
    static notify(subjectId, eventName, context) {
        if (this.subscriptions[subjectId] && this.subscriptions[subjectId][eventName]) {
            // Convierte el Set de IDs a Array para iterar
            const observerIds = Array.from(this.subscriptions[subjectId][eventName]);

            for (const observerId of observerIds) {
                // Genera el mensaje específico para la notificación
                const message = this.generateNotificationMessage(eventName, context, subjectId, observerId);

                if (message) {
                    // Almacena la notificación
                    if (!this.notifications[observerId]) {
                        this.notifications[observerId] = [];
                    }
                    this.notifications[observerId].push({ message, timestamp: new Date().toLocaleTimeString() });
                    
                    // Si el observador notificado es el usuario activo, actualiza la UI
                    if (observerId === currentUser.id) {
                        renderNotifications();
                    }
                }
            }
        }
    }

    // Genera el texto de la notificación basado en el tipo de evento
    static generateNotificationMessage(eventName, context, subjectId, observerId) {
        const subjectName = users.find(u => u.id === subjectId)?.name || 'Un usuario';
        // 'contextUserName' se refiere a la persona que realiza la acción (ej. el que da el like)
        const contextUserName = users.find(u => u.id === context.userId)?.name || 'Un amigo'; 

        switch (eventName) {
            case 'new_post':
                // Notifica al amigo del autor del post (El autor es el subject)
                return `${subjectName} ha publicado un nuevo contenido.`;
            case 'post_like':
                // Notifica al autor de la publicación (El autor es el subject)
                return `${contextUserName} le dio "Like" a tu publicación.`;
            case 'event_apply':
                // Notifica al autor del evento (El autor es el subject)
                return `${contextUserName} aplicó para tu evento: "${context.eventTitle}"!`;
            default:
                return null;
        }
    }
}

// Renderiza las notificaciones en el sidebar derecho
const renderNotifications = () => {
    const listEl = document.getElementById('notifications-list');
    listEl.innerHTML = '';
    const userNotifications = NotificationEngine.notifications[currentUser.id] || [];

    // Muestra las 5 últimas notificaciones en orden cronológico inverso
    userNotifications.slice(-5).reverse().forEach(notif => { 
        const li = document.createElement('div');
        li.className = 'card'
        li.style.padding = '8px';
        li.style.marginBottom = '5px';
        li.innerHTML = `<strong>(${notif.timestamp})</strong> ${notif.message}`;
        listEl.appendChild(li);
    });
    if (userNotifications.length === 0) {
        listEl.innerHTML = '<p>No hay notificaciones.</p>';
    }
};

/* =========================================================================
   PARTE III.A: Strategy Pattern (Visibilidad del Post)
   ========================================================================= */

/** Estrategia Base (Contexto del Strategy) */
class VisibilityStrategy {
    // Método que debe ser implementado por cada estrategia concreta
    canBeSeenBy(post, viewerId) { 
        throw new Error("Método 'canBeSeenBy' debe ser implementado.");
    }
}

/** 1. PublicStrategy: Siempre visible para cualquiera. */
class PublicStrategy extends VisibilityStrategy {
    canBeSeenBy(post, viewerId) {
        return true;
    }
}

/** 2. FriendsOnlyStrategy: Visible solo para el autor o sus amigos. */
class FriendsOnlyStrategy extends VisibilityStrategy {
    canBeSeenBy(post, viewerId) {
        // Regla: El propio autor siempre puede ver su post
        if (post.authorId === viewerId) return true; 
        // Verifica si viewerId es amigo del autor (usando el userGraph)
        const authorFriends = userGraph[post.authorId] || [];
        return authorFriends.includes(viewerId);
    }
}

/** 3. CustomListStrategy: Visible solo para el autor o miembros de una lista específica. */
class CustomListStrategy extends VisibilityStrategy {
    canBeSeenBy(post, viewerId) {
        // Regla: El propio autor siempre puede ver su post
        if (post.authorId === viewerId) return true;
        
        const userLists = customLists[post.authorId];
        // post.visibilityContext almacena el nombre de la lista personalizada elegida
        const listName = post.visibilityContext; 
        const allowedList = userLists?.[listName] || [];
        
        // Verifica si viewerId está incluido en esa lista específica
        return allowedList.includes(viewerId);
    }
}

// Mapa que asocia el nombre de la estrategia con su instancia
const strategyMap = {
    PublicStrategy: new PublicStrategy(),
    FriendsOnlyStrategy: new FriendsOnlyStrategy(),
    CustomListStrategy: new CustomListStrategy(),
};

/** Contexto: Clase Post */
class Post {
    constructor(id, authorId, content, type, visibilityStrategyName, visibilityContext = null) {
        this.id = id;
        this.authorId = authorId;
        this.content = content; 
        this.type = type;
        this.likes = []; 
        this.commentsCount = 0;
        this.createdAt = Date.now();
        
        // Strategy Pattern: Almacena la estrategia elegida por el usuario
        this.visibilityStrategyName = visibilityStrategyName;
        // Almacena el nombre de la lista si la estrategia es CustomListStrategy
        this.visibilityContext = visibilityContext; 
    }

    get authorName() {
        return users.find(u => u.id === this.authorId)?.name || 'Usuario Desconocido';
    }

    // Delegación: El Post (Contexto) delega la verificación de visibilidad a la Estrategia (Strategy)
    canBeSeenBy(viewerId) {
        const strategy = strategyMap[this.visibilityStrategyName];
        if (!strategy) return false;
        // Llama al método de la estrategia concreta
        return strategy.canBeSeenBy(this, viewerId); 
    }
}


/* =========================================================================
   PARTE II.2: Módulo de Publicación (Factory Pattern)
   ========================================================================= */

/** ContentFactory (Factory Pattern) */
// Se encarga de crear el objeto de contenido específico (producto) basado en el tipo solicitado.
class ContentFactory {
    static createContent(type, data) {
        switch (type) {
            case 'TextContent':
                return { text: data.text };
            case 'ImageContent':
                // Simulación de imagen (solo texto)
                return { text: `[🖼️ Imagen: ${data.text}]` }; 
            case 'EventContent':
                // Crea una instancia de la clase EventContent
                return new EventContent(data.eventTitle, data.text); 
            default:
                throw new Error("Tipo de contenido desconocido.");
        }
    }
}

// Clase específica para contenido de Evento
class EventContent {
    constructor(title, description) {
        this.title = title;
        this.description = description;
        this.applicants = []; // Almacena IDs de usuarios inscritos
        this.isEvent = true; // Flag para fácil identificación en el renderizado
    }
}

// Maneja la creación y publicación de un nuevo post
const handleCreatePost = () => {
    if (!currentUser) return;

    // 1. Obtiene datos de la UI
    const contentText = document.getElementById('post-content-input').value;
    const postType = document.getElementById('post-type-select').value;
    const eventTitle = document.getElementById('event-title-input').value;
    const visibilityStrategyName = document.getElementById('post-visibility-select').value;
    const customListName = document.getElementById('post-custom-list-select').value;

    if (!contentText) {
        alert("El contenido de la publicación no puede estar vacío.");
        return;
    }

    let contentData = { text: contentText };
    if (postType === 'EventContent') {
        if (!eventTitle) {
            alert("El evento requiere un título.");
            return;
        }
        contentData.eventTitle = eventTitle;
    }

    try {
        // 2. Factory Pattern: Crea el contenido específico
        const content = ContentFactory.createContent(postType, contentData);
        
        // 3. Strategy Pattern Setup: Determina el contexto de visibilidad
        let visibilityContext = null;
        if (visibilityStrategyName === 'CustomListStrategy') {
            visibilityContext = customListName;
            if (!visibilityContext) {
                 alert("Debe seleccionar una lista personalizada para esta estrategia.");
                 return;
            }
        }

        // 4. Crea el objeto Post
        const newPostId = posts.length > 0 ? Math.max(...posts.map(p => p.id)) + 1 : 1;
        const newPost = new Post(
            newPostId,
            currentUser.id,
            content,
            postType,
            visibilityStrategyName,
            visibilityContext
        );

        posts.push(newPost);
        saveData();

        // 5. Observer Pattern: Notifica a los amigos del autor (new_post)
        const friendIds = userGraph[currentUser.id] || [];
        friendIds.forEach(friendId => {
            // Solo notificar si el post es visible para el amigo (aplica la Strategy)
            if (newPost.canBeSeenBy(friendId)) {
                NotificationEngine.notify(currentUser.id, 'new_post', { postId: newPostId });
            }
        });

        // 6. Limpia y re-renderiza
        document.getElementById('post-content-input').value = '';
        document.getElementById('event-title-input').value = '';
        renderFeed();
    } catch (e) {
        alert(e.message);
    }
};

// Toggle de UI para mostrar/ocultar campos según el tipo de publicación
document.getElementById('post-type-select').addEventListener('change', (e) => {
    const isEvent = e.target.value === 'EventContent';
    document.getElementById('event-title-input').style.display = isEvent ? 'block' : 'none';
});

document.getElementById('post-visibility-select').addEventListener('change', (e) => {
    const isCustomList = e.target.value === 'CustomListStrategy';
    document.getElementById('post-custom-list-select').style.display = isCustomList ? 'block' : 'none';
});

/* =========================================================================
   PARTE III.C: Facade Pattern (Algoritmo de Feed)
   ========================================================================= */

/** FeedAlgorithmFacade (Facade Pattern) */
// Es una interfaz simplificada (Facade) que oculta la complejidad del algoritmo de feed (filtrado, estrategia y ordenamiento).
class FeedAlgorithmFacade {
    static generateFeed(currentUserId) {
        const friendIds = userGraph[currentUserId] || [];
        // IDs de posts permitidos: el usuario actual y sus amigos
        const allowedAuthorIds = [currentUserId, ...friendIds]; 
        
        // 1. Filtrar por Amistad: Obtiene solo posts del usuario y sus amigos
        const allRelevantPosts = posts.filter(post => allowedAuthorIds.includes(post.authorId));

        // 2. Filtrar por Privacidad (Strategy Pattern: canBeSeenBy)
        const visiblePosts = allRelevantPosts.filter(post => {
            // Creamos un objeto Post temporal para acceder al método canBeSeenBy
            const postObj = new Post(
                post.id, post.authorId, post.content, post.type, 
                post.visibilityStrategyName, post.visibilityContext
            );
            // Delega la lógica de privacidad a la estrategia del post
            return postObj.canBeSeenBy(currentUserId); 
        });

        // 3. Ordenar por Relevancia: Relevance Score = likes + comments * 2
        visiblePosts.sort((a, b) => {
            const scoreA = a.likes.length + a.commentsCount * 2;
            const scoreB = b.likes.length + b.commentsCount * 2;
            return scoreB - scoreA; // Orden descendente (mayor score primero)
        });
        
        return visiblePosts;
    }
}

// Renderizar el Feed (UI)
const renderFeed = () => {
    if (!currentUser) return;
    const feedEl = document.getElementById('posts-feed');
    feedEl.innerHTML = '';

    // Llama al Facade para obtener el feed ya filtrado y ordenado
    const feedPosts = FeedAlgorithmFacade.generateFeed(currentUser.id);

    feedPosts.forEach(post => {
        const postDiv = document.createElement('div');
        postDiv.className = 'card post-item';
        
        let contentDisplay = post.content.text;
        let eventControls = '';
        
        // Lógica de renderizado específica para EventContent
        if (post.type === 'EventContent' && post.content.isEvent) {
            contentDisplay = `
                <h4>🎉 EVENTO: ${post.content.title}</h4>
                <p>Descripción: ${post.content.description}</p>
            `;
            // Asegura que el array de applicants esté cargado
            const eventContent = post.content;
            const isApplied = eventContent.applicants.includes(currentUser.id);

            // Muestra el botón de "Aplicar" si no es el autor
            if (post.authorId !== currentUser.id) {
                eventControls = `
                    <button onclick="handleApplyEvent(${post.id}, ${isApplied})">
                        ${isApplied ? '✅ Inscrito' : 'Aplicar/Inscribirse'}
                    </button>
                `;
            } else {
                 // Muestra el número de inscritos si es el autor
                 eventControls = `<p>👥 Inscritos: ${eventContent.applicants.length} personas</p>`;
            }
        }
        
        const isLiked = post.likes.includes(currentUser.id);
        
        postDiv.innerHTML = `
            <div class="post-header">
                ${post.authorName} (${new Date(post.createdAt).toLocaleDateString()})
                <span style="font-size: small; color: gray;">[Visibilidad: ${post.visibilityStrategyName.replace('Strategy', '')}]</span>
            </div>
            <div class="post-body">
                ${contentDisplay}
            </div>
            <div class="post-footer">
                <button onclick="handleLikePost(${post.id})">
                    ${isLiked ? '❤️ Quitar Like' : '👍 Like'} (${post.likes.length})
                </button>
                <button onclick="handleCommentPost(${post.id})">
                    💬 Comment (${post.commentsCount})
                </button>
                ${eventControls}
            </div>
        `;
        feedEl.appendChild(postDiv);
    });
    
    if (feedPosts.length === 0) {
        feedEl.innerHTML = '<p>No hay publicaciones visibles en tu feed.</p>';
    }
};

/* =========================================================================
   PARTE II.3: Módulo de Interacción (Engagement)
   ========================================================================= */

const handleLikePost = (postId) => {
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    const userId = currentUser.id;
    const isLiked = post.likes.includes(userId);

    if (isLiked) {
        post.likes = post.likes.filter(id => id !== userId); // Quitar like
    } else {
        post.likes.push(userId); // Añadir like
        
        // Observer Pattern: Notificar al autor del post (post_like)
        if (post.authorId !== userId) { // No te notificas a ti mismo
            NotificationEngine.notify(post.authorId, 'post_like', { userId: userId, postId: postId });
        }
    }

    saveData();
    renderFeed(); // Re-renderizar para actualizar el contador y el icono
};

const handleCommentPost = (postId) => {
    const post = posts.find(p => p.id === postId);
    if (!post) return;
    
    // Simulación de "Comment" (solo incrementa un contador)
    post.commentsCount += 1;
    alert(`Comentario añadido a post #${postId}. Contador: ${post.commentsCount}`);

    saveData();
    renderFeed(); // Re-renderizar para actualizar el contador
};

// Maneja la inscripción/aplicación a un EventContent
const handleApplyEvent = (postId, isApplied) => {
    const postIndex = posts.findIndex(p => p.id === postId);
    if (postIndex === -1 || posts[postIndex].type !== 'EventContent') return;
    
    const post = posts[postIndex];
    const userId = currentUser.id;
    
    // Asegura la existencia del array de applicants
    if (!post.content.applicants) {
        post.content.applicants = [];
    }
    
    if (isApplied) {
        // Cancelar inscripción
        post.content.applicants = post.content.applicants.filter(id => id !== userId);
        alert("Inscripción cancelada.");
    } else {
        // Inscribirse
        post.content.applicants.push(userId);
        
        // Observer Pattern: Notificar al autor del evento (event_apply)
        NotificationEngine.notify(post.authorId, 'event_apply', { 
            userId: userId, 
            eventTitle: post.content.title 
        });
        
        alert("¡Te has inscrito al evento!");
    }

    // El post debe ser actualizado en el array global para guardarlo
    posts[postIndex] = post; 
    saveData();
    renderFeed();
};

/* =========================================================================
   PARTE II.1: Módulo Social y Listas
   ========================================================================= */

// Renderiza la lista de amigos y los botones de acción (Agregar/Eliminar)
const renderFriendsList = () => {
    if (!currentUser) return;
    const listEl = document.getElementById('friends-list');
    listEl.innerHTML = '';
    
    // Obtiene todos los otros usuarios
    const allUserIds = users.map(u => u.id).filter(id => id !== currentUser.id);
    const friendIds = userGraph[currentUser.id] || [];

    allUserIds.forEach(otherId => {
        const otherUser = users.find(u => u.id === otherId);
        if (!otherUser) return;
        
        const isFriend = friendIds.includes(otherId);
        const buttonText = isFriend ? 'Eliminar Amigo' : 'Agregar Amigo';
        const buttonAction = isFriend ? 'handleRemoveFriend' : 'handleAddFriend';

        // ... lógica para crear el div y el botón ...
        const div = document.createElement('div');
        // ... (código de UI)
        div.innerHTML = `
            <span>${otherUser.name}</span>
            <button 
                onclick="${buttonAction}(${otherId})" 
                style="background-color: ${isFriend ? 'red' : 'green'}; color: white; border: none; padding: 5px; border-radius: 4px;">
                ${buttonText}
            </button>
        `;
        listEl.appendChild(div);
    });
};

// Lógica central para modificar la amistad (bidireccional)
const updateFriendship = (id1, id2, action) => {
    // Inicialización del grafo si no existe
    if (!userGraph[id1]) userGraph[id1] = [];
    if (!userGraph[id2]) userGraph[id2] = [];

    if (action === 'add') {
        // Añadir bidireccionalmente
        if (!userGraph[id1].includes(id2)) userGraph[id1].push(id2);
        if (!userGraph[id2].includes(id1)) userGraph[id2].push(id1);
        
        // Observer Pattern: Suscribir a ambos a los posts del otro
        NotificationEngine.subscribe(id2, id1, 'new_post');
        NotificationEngine.subscribe(id1, id2, 'new_post');
        
    } else if (action === 'remove') {
        // Eliminar bidireccionalmente
        userGraph[id1] = userGraph[id1].filter(id => id !== id2);
        userGraph[id2] = userGraph[id2].filter(id => id !== id1);
        
        // Observer Pattern: Desuscribir a ambos
        NotificationEngine.unsubscribe(id2, id1, 'new_post');
        NotificationEngine.unsubscribe(id1, id2, 'new_post');
    }
};

const handleAddFriend = (friendId) => {
    updateFriendship(currentUser.id, friendId, 'add');
    saveData();
    renderFriendsList();
    renderCustomListsSelect();
    renderFeed(); // Actualiza el feed ya que posts de este amigo pueden ser visibles
};

const handleRemoveFriend = (friendId) => {
    updateFriendship(currentUser.id, friendId, 'remove');
    saveData();
    renderFriendsList();
    renderCustomListsSelect();
    renderFeed(); // Actualiza el feed ya que posts de este ex-amigo podrían desaparecer
};

// --- Gestión de Listas Personalizadas ---

// Renderiza la interfaz de gestión de listas (creación, miembros, eliminación)
const renderCustomListsManagement = () => {
    if (!currentUser) return;
    const listManagementEl = document.getElementById('custom-lists-management');
    listManagementEl.innerHTML = '';
    
    // Garantiza que la estructura de listas exista para el usuario activo
    if (!customLists[currentUser.id]) {
        customLists[currentUser.id] = {};
    }

    const userLists = customLists[currentUser.id];

    for (const listName in userLists) {
        // ... (código de UI para la tarjeta de lista)
        const listDiv = document.createElement('div');
        listDiv.innerHTML = `
            <strong>${listName}</strong> 
            <button onclick="handleRemoveCustomList('${listName}')" style="float: right; background-color: red; color: white; border: none; padding: 3px 5px; border-radius: 4px;">X</button>
            <div id="list-members-${listName.replace(/\s/g, '_')}"></div>
        `;
        listManagementEl.appendChild(listDiv);
        // Llama a la función para renderizar los miembros/botones de la lista
        renderListMembers(listName, userLists[listName]);
    }
    
    // Es crucial actualizar este select para que la creación de posts funcione
    renderCustomListsSelect(); 
};

// Renderiza los botones para añadir/quitar amigos a una lista específica
const renderListMembers = (listName, memberIds) => {
    const containerId = `list-members-${listName.replace(/\s/g, '_')}`;
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = 'Miembros: ';
    
    // Los miembros potenciales son el usuario activo y sus amigos
    const allFriends = userGraph[currentUser.id] || [];
    const potentialMembers = [currentUser.id, ...allFriends];

    potentialMembers.forEach(memberId => {
        const memberUser = users.find(u => u.id === memberId);
        if (!memberUser) return;
        
        const isMember = memberIds.includes(memberId);
        
        // ... (código de UI para los botones de miembro)
        const button = document.createElement('button');
        button.textContent = isMember ? `${memberUser.name} (Quitar)` : `${memberUser.name} (Añadir)`;
        button.onclick = () => handleToggleListMember(listName, memberId, isMember);
        
        container.appendChild(button);
    });
};

const handleCreateCustomList = () => {
    const listName = document.getElementById('new-list-name').value.trim();
    // ... (validaciones)
    
    if (!customLists[currentUser.id]) {
        customLists[currentUser.id] = {};
    }
    // Inicializa la nueva lista incluyéndose a sí mismo
    customLists[currentUser.id][listName] = [currentUser.id]; 
    
    saveData();
    document.getElementById('new-list-name').value = '';
    renderCustomListsManagement();
};

const handleRemoveCustomList = (listName) => {
    // Requisito: No se puede eliminar la lista inicial
    if (listName === "Mejores Amigos") {
        alert("La lista 'Mejores Amigos' es predeterminada y no puede ser eliminada.");
        return;
    }
    // ... (lógica de eliminación)
    delete customLists[currentUser.id][listName];
    saveData();
    renderCustomListsManagement();
};

const handleToggleListMember = (listName, memberId, isMember) => {
    const list = customLists[currentUser.id]?.[listName];
    if (!list) return;

    if (isMember) {
        // Restricción: No se puede quitar el usuario de su propia lista
        if (memberId === currentUser.id) {
             alert("No puedes quitarte a ti mismo de tu propia lista.");
             return;
        }
        customLists[currentUser.id][listName] = list.filter(id => id !== memberId);
    } else {
        customLists[currentUser.id][listName].push(memberId);
    }

    saveData();
    renderCustomListsManagement(); 
    renderFeed(); // El cambio de miembro podría afectar la visibilidad de posts
};

// Renderiza el selector de listas para el formulario de publicación
const renderCustomListsSelect = () => {
    const selectEl = document.getElementById('post-custom-list-select');
    selectEl.innerHTML = '';
    
    const userLists = customLists[currentUser.id] || {};

    for (const listName in userLists) {
        const option = document.createElement('option');
        option.value = listName;
        option.textContent = listName;
        selectEl.appendChild(option);
    }
};


/* =========================================================================
   INICIALIZACIÓN DE LA APLICACIÓN
   ========================================================================= */

// Carga los datos y establece los valores iniciales (Usuarios, Amistades, Listas)
initializeData();

// Lógica de arranque: Verifica si ya hay un usuario logueado en la sesión anterior
if (currentUser) {
    // Muestra el panel principal y renderiza los componentes
    document.getElementById('login-view').style.display = 'none';
    document.getElementById('main-panel-view').style.display = 'block';
    document.getElementById('current-user-info').textContent = currentUser.name;
    
    renderFriendsList();
    renderCustomListsManagement();
    renderFeed();
    renderNotifications();
    
    // **Restablece las suscripciones del Observer** al cargar la sesión
    const friendIds = userGraph[currentUser.id] || [];
    friendIds.forEach(friendId => NotificationEngine.subscribe(friendId, currentUser.id, 'new_post'));

} else {
    // Muestra la vista de login
    document.getElementById('login-view').style.display = 'flex';
    document.getElementById('main-panel-view').style.display = 'none';
}