/* =========================================================================
   CLON DE FACEBOOK - LÓGICA PRINCIPAL (main.js)
   Este archivo maneja la persistencia (localStorage) y aplica 
   Patrones de Diseño: Strategy (Visibilidad), Observer (Notificaciones) y Facade (Feed).
   ========================================================================= */

/* -------------------------------------------------------------------------
   I. CONFIGURACIÓN Y PERSISTENCIA DE DATOS
   ------------------------------------------------------------------------- */

// Función de Hashing simple: Simula cómo se guardaría una contraseña de forma segura.
// Toma un texto (contraseña) y genera un número único (hash) que no se puede revertir fácilmente.
const simpleHash = (str) => {
    let hash = 0;
    if (str.length === 0) return hash.toString();
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash |= 0; // Convierte a entero de 32 bits
    }
    return hash.toString();
};

// Variables globales de estado: Contienen toda la información de la aplicación en memoria.
let currentUser = null; // El objeto del usuario que está actualmente logueado.
let users = [];         // Lista de todos los usuarios registrados.
let posts = [];         // Lista de todas las publicaciones (incluye likes, comentarios).
let userGraph = {};     // El "Mapa de Amistades": { id_usuario: [id_amigo1, id_amigo2, ...] }
let customLists = {};   // Listas personalizadas de cada usuario: { id_usuario: { "Familia": [id1, id2] } }

// Claves usadas para guardar/cargar la información en el navegador (localStorage).
const LS_KEYS = {
    USERS: 'fb_clone_users',
    POSTS: 'fb_clone_posts',
    USER_GRAPH: 'fb_clone_user_graph',
    CUSTOM_LISTS: 'fb_clone_custom_lists',
};

// Carga los datos guardados en el navegador (localStorage) al iniciar la app.
const loadData = () => {
    // 1. Cargamos primero los usuarios para que podamos resolver los nombres de los autores.
    users = JSON.parse(localStorage.getItem(LS_KEYS.USERS) || '[]');
    // 2. Cargamos el resto de la información.
    posts = JSON.parse(localStorage.getItem(LS_KEYS.POSTS) || '[]');
    userGraph = JSON.parse(localStorage.getItem(LS_KEYS.USER_GRAPH) || '{}');
    customLists = JSON.parse(localStorage.getItem(LS_KEYS.CUSTOM_LISTS) || '{}');
};

// Guarda el estado actual de las variables globales en el navegador (localStorage).
const saveData = () => {
    localStorage.setItem(LS_KEYS.USERS, JSON.stringify(users));
    localStorage.setItem(LS_KEYS.POSTS, JSON.stringify(posts));
    localStorage.setItem(LS_KEYS.USER_GRAPH, JSON.stringify(userGraph));
    localStorage.setItem(LS_KEYS.CUSTOM_LISTS, JSON.stringify(customLists));
};

// ===================================================
// FUNCIÓN CLAVE PARA LA CORRECCIÓN DE PERSISTENCIA (Re-Hidratación)
// Problema: localStorage guarda las clases (Post) como objetos planos, perdiendo sus métodos.
// Solución: Esta función convierte esos objetos planos de vuelta a instancias de la clase Post.
// ===================================================
const rehydrateData = () => {
    // Itera sobre el array de posts cargado y lo reemplaza con instancias de la clase Post.
    posts = posts.map(rawPost => {
        // Creamos la nueva instancia usando el constructor
        const postInstance = new Post(
            rawPost.id, 
            rawPost.authorId, 
            rawPost.content,
            rawPost.type, 
            rawPost.visibilityStrategyName, 
            rawPost.visibilityContext
        );

        // Transferimos manualmente las propiedades de estado (likes, commentsCount, etc.)
        postInstance.likes = rawPost.likes || [];
        postInstance.commentsCount = rawPost.commentsCount || 0;
        postInstance.createdAt = rawPost.createdAt;

        // Ajuste para Eventos: Asegura que la bandera de evento esté presente después de cargar.
        if (postInstance.type === 'EventContent' && postInstance.content) {
            postInstance.content.isEvent = true;
            if (!postInstance.content.applicants) {
                postInstance.content.applicants = [];
            }
        }

        return postInstance;
    });
};

// Inicializa o carga todos los datos al comienzo de la aplicación.
const initializeData = () => {
    loadData();      // 1. Carga los datos (objetos planos).
    rehydrateData(); // 2. Restaura las instancias de clase Post (corrige el error "undefined").

    // Si no existen usuarios (es la primera vez que se ejecuta la app):
    if (users.length === 0) {
        // Inicialización de los 3 usuarios fijos con contraseña hasheada
        users = [
            { id: 1, name: 'Omar Acosta', email: 'omar@mail.com', password: simpleHash('1234') },
            { id: 2, name: 'Juan Calvache', email: 'juan@mail.com', password: simpleHash('1234') },
            { id: 3, name: 'Sara Vélez', email: 'sara@mail.com', password: simpleHash('1234') },
        ];
        
        // Configuración de la red de amistad inicial (todos son amigos de todos)
        const allIds = [1, 2, 3];
        userGraph = {};
        for (const id of allIds) {
            userGraph[id] = allIds.filter(otherId => otherId !== id);
        }

        // Creación de la lista predeterminada "Mejores Amigos"
        customLists = {};
        for (const user of users) {
            customLists[user.id] = {};
            customLists[user.id]["Mejores Amigos"] = allIds;
        }

        saveData(); // Guarda la configuración inicial en localStorage.
    }
    
    // Si deseas que las publicaciones se borren en cada inicio, descomenta la siguiente sección:
    /*
    posts = []; 
    localStorage.setItem(LS_KEYS.POSTS, JSON.stringify(posts)); 
    console.log("Publicaciones eliminadas al iniciar la aplicación.");
    */
};

/* -------------------------------------------------------------------------
   II. AUTENTICACIÓN Y VISTAS
   ------------------------------------------------------------------------- */

// Maneja el intento de inicio de sesión.
const handleLogin = () => {
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const message = document.getElementById('login-message');

    // Busca un usuario que coincida con el email y la contraseña (hasheada).
    const user = users.find(u => u.email === email && u.password === simpleHash(password));

    if (user) {
        currentUser = user; // Establece el usuario como activo.
        // Cambia la vista de Login al Panel Principal.
        document.getElementById('login-view').style.display = 'none';
        document.getElementById('main-panel-view').style.display = 'block';
        document.getElementById('current-user-info').textContent = currentUser.name;
        
        // Carga la información en la interfaz del panel principal.
        renderFriendsList();
        renderCustomListsManagement();
        renderFeed();
        renderNotifications();

        // **Observer Pattern Setup**: Suscribe al usuario para recibir notificaciones de nuevos posts de sus amigos.
        const friendIds = userGraph[currentUser.id] || [];
        friendIds.forEach(friendId => NotificationEngine.subscribe(friendId, currentUser.id, 'new_post'));
    } else {
        message.textContent = 'Credenciales inválidas.';
    }
};

// Maneja el cierre de sesión.
const handleLogout = () => {
    // **Observer Pattern Cleanup**: Desuscribe al usuario de todas las notificaciones al salir.
    NotificationEngine.unsubscribeAll(currentUser.id); 

    currentUser = null;
    // Vuelve a la vista de Login.
    document.getElementById('login-view').style.display = 'flex';
    document.getElementById('main-panel-view').style.display = 'none';
};

// Maneja el intento de registro (simulado).
const handleRegister = () => {
    alert("La funcionalidad de Registro está habilitada, pero para este ejercicio, use los usuarios predefinidos: omar@mail.com, juan@mail.com, sara@mail.com | Contraseña: 1234.");
};

/* -------------------------------------------------------------------------
   III. PATRÓN OBSERVER (Notificaciones)
   ------------------------------------------------------------------------- */

/**
 * NotificationEngine (Sujeto / Subject)
 * Es el centro de mando que gestiona quién escucha (observador) a quién (sujeto) 
 * y qué evento (notificación) debe enviarse.
 */
class NotificationEngine {
    // Almacena las suscripciones: { id_sujeto: { 'evento': Set<id_observador> } }
    static subscriptions = {}; 
    // Almacena las notificaciones pendientes para cada usuario: { id_usuario: [ {mensaje, hora}, ... ] }
    static notifications = {}; 

    // Añade un observador (usuario) a la lista de escucha de un evento específico de un sujeto (otro usuario/post).
    static subscribe(subjectId, observerId, eventName) {
        if (!this.subscriptions[subjectId]) this.subscriptions[subjectId] = {};
        if (!this.subscriptions[subjectId][eventName]) this.subscriptions[subjectId][eventName] = new Set();
        this.subscriptions[subjectId][eventName].add(observerId);
    }

    // Elimina a un observador de TODAS las listas (se usa al cerrar sesión).
    static unsubscribeAll(observerId) {
        for (const subjectId in this.subscriptions) {
            for (const eventName in this.subscriptions[subjectId]) {
                this.subscriptions[subjectId][eventName].delete(observerId);
            }
        }
    }

    // Notifica a todos los observadores que están suscritos a un evento específico.
    static notify(subjectId, eventName, context) {
        if (this.subscriptions[subjectId] && this.subscriptions[subjectId][eventName]) {
            const observerIds = Array.from(this.subscriptions[subjectId][eventName]);

            for (const observerId of observerIds) {
                const message = this.generateNotificationMessage(eventName, context, subjectId, observerId);

                if (message) {
                    if (!this.notifications[observerId]) this.notifications[observerId] = [];
                    // Almacena la notificación con su timestamp
                    this.notifications[observerId].push({ message, timestamp: new Date().toLocaleTimeString() });
                    
                    // Si el usuario notificado es el que está activo, actualiza la interfaz
                    if (observerId === currentUser.id) {
                        renderNotifications();
                    }
                }
            }
        }
    }

    // Crea el texto de la notificación basado en el tipo de evento.
    static generateNotificationMessage(eventName, context, subjectId, observerId) {
        const subjectName = users.find(u => u.id === subjectId)?.name || 'Un usuario';
        const contextUserName = users.find(u => u.id === context.userId)?.name || 'Un amigo';

        switch (eventName) {
            case 'new_post':
                return `${subjectName} ha publicado un nuevo contenido.`;
            case 'post_like':
                return `${contextUserName} le dio "Like" a tu publicación.`;
            case 'event_apply':
                return `${contextUserName} aplicó para tu evento: "${context.eventTitle}"!`;
            default:
                return null;
        }
    }
}

// Renderiza la lista de notificaciones en el panel lateral.
const renderNotifications = () => {
    const listEl = document.getElementById('notifications-list');
    listEl.innerHTML = '';
    const userNotifications = NotificationEngine.notifications[currentUser.id] || [];

    // Muestra las últimas 5 notificaciones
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

/* -------------------------------------------------------------------------
   IV. PATRÓN STRATEGY (Visibilidad) y Factory (Contenido)
   ------------------------------------------------------------------------- */

// --- Clases Strategy (Estrategias de Visibilidad) ---

/** Strategy Base: Define el contrato. */
class VisibilityStrategy {
    // Este método debe decir SI o NO puede ver el post el usuario (viewerId).
    canBeSeenBy(post, viewerId) {
        throw new Error("Método 'canBeSeenBy' debe ser implementado.");
    }
}

/** Estrategia 1: Público - cualquiera lo ve. */
class PublicStrategy extends VisibilityStrategy {
    canBeSeenBy(post, viewerId) { return true; }
}

/** Estrategia 2: Sólo Amigos - solo lo ven amigos o el autor. */
class FriendsOnlyStrategy extends VisibilityStrategy {
    canBeSeenBy(post, viewerId) {
        if (post.authorId === viewerId) return true; // El autor siempre ve su post
        const authorFriends = userGraph[post.authorId] || [];
        return authorFriends.includes(viewerId); // ¿Es amigo del autor?
    }
}

/** Estrategia 3: Lista Personalizada - solo lo ven miembros de la lista o el autor. */
class CustomListStrategy extends VisibilityStrategy {
    canBeSeenBy(post, viewerId) {
        if (post.authorId === viewerId) return true; // El autor siempre ve su post
        const userLists = customLists[post.authorId];
        // Busca la lista específica guardada en post.visibilityContext
        const allowedList = userLists?.[post.visibilityContext] || [];
        return allowedList.includes(viewerId); // ¿Está en la lista permitida?
    }
}

// Mapeo: Asocia el nombre de la estrategia con la instancia de su clase.
const strategyMap = {
    PublicStrategy: new PublicStrategy(),
    FriendsOnlyStrategy: new FriendsOnlyStrategy(),
    CustomListStrategy: new CustomListStrategy(),
};

// --- Clase Post (Contexto del Strategy) ---

class Post {
    constructor(id, authorId, content, type, visibilityStrategyName, visibilityContext = null) {
        this.id = id;
        this.authorId = authorId;
        this.content = content; 
        this.type = type;
        this.likes = []; 
        this.commentsCount = 0;
        this.createdAt = Date.now();
        this.visibilityStrategyName = visibilityStrategyName; // Nombre de la estrategia
        this.visibilityContext = visibilityContext;           // Nombre de la lista (si aplica)
    }

    // Getter para obtener el nombre del autor a partir del ID.
    get authorName() {
        return users.find(u => u.id === this.authorId)?.name || 'Usuario Desconocido';
    }

    // Delegación: El Post delega la lógica de visibilidad a la estrategia seleccionada.
    canBeSeenBy(viewerId) {
        const strategy = strategyMap[this.visibilityStrategyName];
        if (!strategy) return false;
        return strategy.canBeSeenBy(this, viewerId);
    }
}

// --- Content Factory (Patrón Factory) ---

// Clase para contenido de Eventos (el producto más complejo).
class EventContent {
    constructor(title, description) {
        this.title = title;
        this.description = description;
        this.applicants = []; // Usuarios inscritos
        this.isEvent = true;  // Bandera para identificarlo fácilmente
    }
}

/** Factory: Encargado de crear el objeto de contenido correcto según el tipo. */
class ContentFactory {
    static createContent(type, data) {
        switch (type) {
            case 'TextContent':
                return { text: data.text }; // Objeto simple
            case 'ImageContent':
                return { text: `[🖼️ Imagen: ${data.text}]` }; // Objeto simple (simulado)
            case 'EventContent':
                // Devuelve una INSTANCIA de la clase EventContent
                return new EventContent(data.eventTitle, data.text);
            default:
                throw new Error("Tipo de contenido desconocido.");
        }
    }
}

// Función que se llama al pulsar "Publicar"
const handleCreatePost = () => {
    if (!currentUser) return;

    // Obtener todos los datos de los campos de publicación
    const contentText = document.getElementById('post-content-input').value;
    const postType = document.getElementById('post-type-select').value;
    const eventTitle = document.getElementById('event-title-input').value;
    const visibilityStrategyName = document.getElementById('post-visibility-select').value;
    const customListName = document.getElementById('post-custom-list-select').value;

    if (!contentText) { alert("El contenido no puede estar vacío."); return; }
    
    let contentData = { text: contentText };
    if (postType === 'EventContent') {
        if (!eventTitle) { alert("El evento requiere un título."); return; }
        contentData.eventTitle = eventTitle;
    }

    try {
        // Factory Pattern: Crea el contenido (Text, Image o Event)
        const content = ContentFactory.createContent(postType, contentData);
        
        // Strategy Pattern: Configura la visibilidad
        let visibilityContext = null;
        if (visibilityStrategyName === 'CustomListStrategy') {
            visibilityContext = customListName;
            if (!visibilityContext) { alert("Debe seleccionar una lista personalizada."); return; }
        }

        // Crea la nueva instancia de Post
        const newPostId = posts.length > 0 ? Math.max(...posts.map(p => p.id)) + 1 : 1;
        const newPost = new Post(
            newPostId, currentUser.id, content, postType, visibilityStrategyName, visibilityContext
        );

        posts.push(newPost);
        saveData();

        // Observer Pattern: Notifica a los amigos si el post es visible para ellos
        const friendIds = userGraph[currentUser.id] || [];
        friendIds.forEach(friendId => {
            if (newPost.canBeSeenBy(friendId)) {
                NotificationEngine.notify(currentUser.id, 'new_post', { postId: newPostId });
            }
        });

        document.getElementById('post-content-input').value = '';
        document.getElementById('event-title-input').value = '';
        renderFeed();
    } catch (e) {
        alert(e.message);
    }
};

// Lógica para mostrar/ocultar campos en la interfaz (UI) según el tipo de post.
document.getElementById('post-type-select').addEventListener('change', (e) => {
    const isEvent = e.target.value === 'EventContent';
    document.getElementById('event-title-input').style.display = isEvent ? 'block' : 'none';
});

document.getElementById('post-visibility-select').addEventListener('change', (e) => {
    const isCustomList = e.target.value === 'CustomListStrategy';
    document.getElementById('post-custom-list-select').style.display = isCustomList ? 'block' : 'none';
});

/* -------------------------------------------------------------------------
   V. PATRÓN FACADE (Algoritmo de Feed) y Renderizado
   ------------------------------------------------------------------------- */

/** FeedAlgorithmFacade (Fachada) */
// Simplifica el complejo proceso de generar el feed, ocultando las etapas de filtrado y ordenamiento.
class FeedAlgorithmFacade {
    static generateFeed(currentUserId) {
        const friendIds = userGraph[currentUserId] || [];
        // Define quiénes son los autores de publicaciones relevantes: el usuario y sus amigos.
        const allowedAuthorIds = [currentUserId, ...friendIds];
        
        // 1. Filtrar por Amistad: Solo posts de autores relevantes.
        const allRelevantPosts = posts.filter(post => allowedAuthorIds.includes(post.authorId));

        // 2. Filtrar por Privacidad: Usa el método 'canBeSeenBy' del Strategy Pattern.
        const visiblePosts = allRelevantPosts.filter(post => {
            // Como re-hidratamos los posts, podemos llamar directamente al método de la instancia.
            return post.canBeSeenBy(currentUserId);
        });

        // 3. Ordenar por Relevancia: (Likes + Comentarios * 2) en orden descendente.
        visiblePosts.sort((a, b) => {
            const scoreA = a.likes.length + a.commentsCount * 2;
            const scoreB = b.likes.length + b.commentsCount * 2;
            return scoreB - scoreA; // Ordena del más relevante al menos.
        });
        
        return visiblePosts;
    }
}

// Renderiza todas las publicaciones en el área del feed.
const renderFeed = () => {
    if (!currentUser) return;
    const feedEl = document.getElementById('posts-feed');
    feedEl.innerHTML = '';

    // Llama al Facade para obtener la lista final de posts a mostrar
    const feedPosts = FeedAlgorithmFacade.generateFeed(currentUser.id);

    feedPosts.forEach(post => {
        const postDiv = document.createElement('div');
        postDiv.className = 'card post-item';
        
        let contentDisplay = post.content.text;
        let eventControls = '';
        
        // Lógica para mostrar eventos
        if (post.type === 'EventContent' && post.content.isEvent) {
            contentDisplay = `
                <h4>🎉 EVENTO: ${post.content.title}</h4>
                <p>Descripción: ${post.content.description}</p>
            `;
            const eventContent = post.content;
            const isApplied = eventContent.applicants.includes(currentUser.id);

            if (post.authorId !== currentUser.id) {
                // Botón para aplicar/desapuntar si no es el autor
                eventControls = `
                    <button onclick="handleApplyEvent(${post.id}, ${isApplied})">
                        ${isApplied ? '✅ Inscrito' : 'Aplicar/Inscribirse'}
                    </button>
                `;
            } else {
                 // Contador de inscritos si es el autor
                 eventControls = `<p>👥 Inscritos: ${eventContent.applicants.length} personas</p>`;
            }
        }
        
        const isLiked = post.likes.includes(currentUser.id);
        
        // Renderizado del post
        postDiv.innerHTML = `
            <div class="post-header">
                <strong>${post.authorName}</strong> (${new Date(post.createdAt).toLocaleDateString()})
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

/* -------------------------------------------------------------------------
   VI. MÓDULO SOCIAL Y DE INTERACCIÓN
   ------------------------------------------------------------------------- */

// --- Interacción (Likes/Comments/Eventos) ---

const handleLikePost = (postId) => {
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    const userId = currentUser.id;
    const isLiked = post.likes.includes(userId);

    if (isLiked) {
        post.likes = post.likes.filter(id => id !== userId); // Quita el like
    } else {
        post.likes.push(userId); // Añade el like
        
        // Observer Pattern: Notificar al autor del post sobre el like.
        if (post.authorId !== userId) {
            NotificationEngine.notify(post.authorId, 'post_like', { userId: userId, postId: postId });
        }
    }

    saveData();
    renderFeed();
};

const handleCommentPost = (postId) => {
    const post = posts.find(p => p.id === postId);
    if (!post) return;
    
    // Simulación: solo incrementa un contador
    post.commentsCount += 1;
    alert(`Comentario añadido a post #${postId}. Contador: ${post.commentsCount}`);

    saveData();
    renderFeed();
};

const handleApplyEvent = (postId, isApplied) => {
    const postIndex = posts.findIndex(p => p.id === postId);
    if (postIndex === -1 || posts[postIndex].type !== 'EventContent') return;
    
    const post = posts[postIndex];
    const userId = currentUser.id;
    
    if (!post.content.applicants) {
        post.content.applicants = [];
    }
    
    if (isApplied) {
        post.content.applicants = post.content.applicants.filter(id => id !== userId);
        alert("Inscripción cancelada.");
    } else {
        post.content.applicants.push(userId);
        
        // Observer Pattern: Notificar al autor del evento sobre la nueva aplicación.
        NotificationEngine.notify(post.authorId, 'event_apply', { 
            userId: userId, 
            eventTitle: post.content.title 
        });
        
        alert("¡Te has inscrito al evento!");
    }

    posts[postIndex] = post; 
    saveData();
    renderFeed();
};

// --- Gestión de Amigos ---

// Renderiza la lista de usuarios y los botones Agregar/Eliminar Amigo.
const renderFriendsList = () => {
    if (!currentUser) return;
    const listEl = document.getElementById('friends-list');
    listEl.innerHTML = '';
    
    const allUserIds = users.map(u => u.id).filter(id => id !== currentUser.id);
    const friendIds = userGraph[currentUser.id] || [];

    allUserIds.forEach(otherId => {
        const otherUser = users.find(u => u.id === otherId);
        if (!otherUser) return;
        
        const isFriend = friendIds.includes(otherId);
        const buttonText = isFriend ? 'Eliminar Amigo' : 'Agregar Amigo';
        const buttonAction = isFriend ? 'handleRemoveFriend' : 'handleAddFriend';
        const buttonColor = isFriend ? 'red' : 'green';

        const div = document.createElement('div');
        div.style.display = 'flex';
        div.style.justifyContent = 'space-between';
        div.style.alignItems = 'center';
        div.style.padding = '5px 0';
        
        div.innerHTML = `
            <span>${otherUser.name}</span>
            <button 
                onclick="${buttonAction}(${otherId})" 
                style="background-color: ${buttonColor}; color: white; border: none; padding: 5px; border-radius: 4px;">
                ${buttonText}
            </button>
        `;
        listEl.appendChild(div);
    });
};

// Lógica central para modificar la amistad (bidireccional) y gestionar las suscripciones (Observer).
const updateFriendship = (id1, id2, action) => {
    if (!userGraph[id1]) userGraph[id1] = [];
    if (!userGraph[id2]) userGraph[id2] = [];

    if (action === 'add') {
        // Añadir amistad bidireccional
        if (!userGraph[id1].includes(id2)) userGraph[id1].push(id2);
        if (!userGraph[id2].includes(id1)) userGraph[id2].push(id1);
        
        // Observer: Suscribir a ambos a los nuevos posts del otro.
        NotificationEngine.subscribe(id2, id1, 'new_post');
        NotificationEngine.subscribe(id1, id2, 'new_post');
    } else if (action === 'remove') {
        // Eliminar amistad bidireccional
        userGraph[id1] = userGraph[id1].filter(id => id !== id2);
        userGraph[id2] = userGraph[id2].filter(id => id !== id1);
        
        // Observer: Desuscribir a ambos.
        NotificationEngine.unsubscribe(id2, id1, 'new_post');
        NotificationEngine.unsubscribe(id1, id2, 'new_post');
    }
};

const handleAddFriend = (friendId) => {
    updateFriendship(currentUser.id, friendId, 'add');
    saveData();
    renderFriendsList();
    renderCustomListsSelect();
    renderFeed();
};

const handleRemoveFriend = (friendId) => {
    updateFriendship(currentUser.id, friendId, 'remove');
    saveData();
    renderFriendsList();
    renderCustomListsSelect();
    renderFeed();
};

// --- Gestión de Listas Personalizadas ---

// Renderiza la interfaz para crear y modificar listas.
const renderCustomListsManagement = () => {
    if (!currentUser) return;
    const listManagementEl = document.getElementById('custom-lists-management');
    listManagementEl.innerHTML = '';
    
    if (!customLists[currentUser.id]) {
        customLists[currentUser.id] = {};
    }

    const userLists = customLists[currentUser.id];

    for (const listName in userLists) {
        const listDiv = document.createElement('div');
        listDiv.className = 'card';
        listDiv.style.padding = '10px';
        listDiv.style.marginBottom = '10px';
        
        listDiv.innerHTML = `
            <strong>${listName}</strong> 
            <button onclick="handleRemoveCustomList('${listName}')" style="float: right; background-color: red; color: white; border: none; padding: 3px 5px; border-radius: 4px;">X</button>
            <div id="list-members-${listName.replace(/\s/g, '_')}"></div>
        `;
        listManagementEl.appendChild(listDiv);
        renderListMembers(listName, userLists[listName]);
    }
    
    // Es crucial actualizar el selector de listas para el formulario de publicación.
    renderCustomListsSelect(); 
};

// Renderiza los botones para añadir/quitar amigos de una lista específica.
const renderListMembers = (listName, memberIds) => {
    const containerId = `list-members-${listName.replace(/\s/g, '_')}`;
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = 'Miembros: ';
    
    // Miembros potenciales: el usuario actual y sus amigos.
    const allFriends = userGraph[currentUser.id] || [];
    const potentialMembers = [currentUser.id, ...allFriends];

    potentialMembers.forEach(memberId => {
        const memberUser = users.find(u => u.id === memberId);
        if (!memberUser) return;
        
        const isMember = memberIds.includes(memberId);
        
        const button = document.createElement('button');
        button.textContent = isMember ? `${memberUser.name} (Quitar)` : `${memberUser.name} (Añadir)`;
        button.style.backgroundColor = isMember ? 'orange' : 'skyblue';
        button.style.color = 'white';
        // ... (Estilos de botón)
        button.onclick = () => handleToggleListMember(listName, memberId, isMember);
        
        container.appendChild(button);
    });
};

const handleCreateCustomList = () => {
    const listName = document.getElementById('new-list-name').value.trim();
    if (!listName) { alert("El nombre de la lista no puede estar vacío."); return; }
    if (customLists[currentUser.id]?.[listName]) { alert("Ya existe una lista con ese nombre."); return; }
    
    if (!customLists[currentUser.id]) {
        customLists[currentUser.id] = {};
    }
    // Inicializa la lista incluyéndose a sí mismo
    customLists[currentUser.id][listName] = [currentUser.id]; 
    
    saveData();
    document.getElementById('new-list-name').value = '';
    renderCustomListsManagement();
};

const handleRemoveCustomList = (listName) => {
    if (listName === "Mejores Amigos") {
        alert("La lista 'Mejores Amigos' es predeterminada y no puede ser eliminada.");
        return;
    }
    if (confirm(`¿Estás seguro de que quieres eliminar la lista "${listName}"?`)) {
        delete customLists[currentUser.id][listName];
        saveData();
        renderCustomListsManagement();
    }
};

const handleToggleListMember = (listName, memberId, isMember) => {
    const list = customLists[currentUser.id]?.[listName];
    if (!list) return;

    if (isMember) {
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
    renderFeed();
};

// Renderiza las opciones de listas para el selector de privacidad del formulario de publicación.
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


/* -------------------------------------------------------------------------
   VII. INICIALIZACIÓN DE LA APLICACIÓN
   ------------------------------------------------------------------------- */

// Punto de entrada: Inicia todo el proceso.
initializeData();

// Verifica si hay un usuario logueado al cargar la página (ej. si no cerró sesión)
if (currentUser) {
    // Si hay usuario, muestra el panel principal y renderiza todo.
    document.getElementById('login-view').style.display = 'none';
    document.getElementById('main-panel-view').style.display = 'block';
    document.getElementById('current-user-info').textContent = currentUser.name;
    
    renderFriendsList();
    renderCustomListsManagement();
    renderFeed();
    renderNotifications();
    
    // Restablecer suscripciones del Observer (necesario si se recarga la página)
    const friendIds = userGraph[currentUser.id] || [];
    friendIds.forEach(friendId => NotificationEngine.subscribe(friendId, currentUser.id, 'new_post'));
} else {
    // Si no hay usuario, muestra la vista de login.
    document.getElementById('login-view').style.display = 'flex';
    document.getElementById('main-panel-view').style.display = 'none';
}