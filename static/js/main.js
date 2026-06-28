const socket = io();

// ESTADO GENERAL
let miPerfil = { username: "", id_unico: "", foto: null, bio: "" };
let misContactosAlias = JSON.parse(localStorage.getItem('nexdo_alias')) || {}; 
let salasAbiertas = {}; 
let salaActiva = null;
let idContactoViendo = null; // Para el modal de perfil

// TODOS LOS EMOJIS NORMALES
const nexdoEmojis = ["😀","😂","🤣","😊","🥰","😍","😒","😭","😤","😡","🤬","🤯","👍","👎","👏","🙌","❤️","🔥","✨","🎉","💯","✅","👀","🚀"];

window.onload = () => {
    const guardado = localStorage.getItem('nexdo_perfil');
    if (guardado) {
        miPerfil = JSON.parse(guardado);
        socket.emit('recuperar_cuenta', { id_unico: miPerfil.id_unico });
    } else {
        document.getElementById('login-overlay').classList.remove('hidden');
    }
    renderizarSelectorEmojis();
};

document.getElementById('btn-logout').addEventListener('click', () => {
    if (confirm("¿Cerrar sesión? Necesitarás tu ID para volver a entrar.")) {
        localStorage.removeItem('nexdo_perfil');
        window.location.reload(); 
    }
});

// LOGICA DE LOGIN Y FOTOS
let fotoRegistroTemp = null;
document.getElementById('login-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if(file) {
        const reader = new FileReader();
        reader.onload = (evt) => {
            fotoRegistroTemp = evt.target.result;
            document.getElementById('login-avatar-preview').innerHTML = `<img src="${fotoRegistroTemp}">`;
        };
        reader.readAsDataURL(file);
    }
});

document.getElementById('link-recover').addEventListener('click', () => {
    document.getElementById('login-register-view').classList.add('hidden');
    document.getElementById('login-recover-view').classList.remove('hidden');
});
document.getElementById('link-back-register').addEventListener('click', () => {
    document.getElementById('login-recover-view').classList.add('hidden');
    document.getElementById('login-register-view').classList.remove('hidden');
});

document.getElementById('btn-register').addEventListener('click', () => {
    const nombre = document.getElementById('login-name-input').value.trim();
    const bio = document.getElementById('login-bio-input').value.trim();
    if(nombre.length < 2) return alert("Ingresa un nombre válido");
    socket.emit('registrar_nuevo', { username: nombre, bio: bio || "¡Hola! Estoy usando Nexdo Social.", foto: fotoRegistroTemp });
});

document.getElementById('btn-recover').addEventListener('click', () => {
    const idReq = document.getElementById('login-id-input').value.trim();
    if(idReq.length !== 5) return alert("El ID debe tener 5 dígitos");
    socket.emit('recuperar_cuenta', { id_unico: idReq });
});

socket.on('login_exitoso', (data) => {
    miPerfil = data;
    localStorage.setItem('nexdo_perfil', JSON.stringify(miPerfil));
    document.getElementById('login-overlay').classList.add('hidden');
    actualizarMiInterfaz();
});
socket.on('error_sistema', (data) => alert(data.mensaje));

// CONFIGURACIÓN PROPIA
let fotoSettingsTemp = null;
document.getElementById('btn-open-settings').addEventListener('click', () => {
    document.getElementById('settings-name-input').value = miPerfil.username;
    document.getElementById('settings-bio-input').value = miPerfil.bio;
    document.getElementById('settings-avatar-preview').innerHTML = crearHtmlAvatar(miPerfil.username, miPerfil.foto);
    document.getElementById('settings-overlay').classList.remove('hidden');
});
document.getElementById('settings-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if(file) {
        const reader = new FileReader();
        reader.onload = (evt) => {
            fotoSettingsTemp = evt.target.result;
            document.getElementById('settings-avatar-preview').innerHTML = `<img src="${fotoSettingsTemp}">`;
        };
        reader.readAsDataURL(file);
    }
});
document.getElementById('btn-close-settings').addEventListener('click', () => { document.getElementById('settings-overlay').classList.add('hidden'); });
document.getElementById('btn-save-settings').addEventListener('click', () => {
    socket.emit('actualizar_perfil', {
        username: document.getElementById('settings-name-input').value.trim() || miPerfil.username,
        bio: document.getElementById('settings-bio-input').value.trim() || miPerfil.bio,
        foto: fotoSettingsTemp || miPerfil.foto
    });
});
socket.on('perfil_actualizado', (data) => {
    miPerfil = data;
    localStorage.setItem('nexdo_perfil', JSON.stringify(miPerfil));
    document.getElementById('settings-overlay').classList.add('hidden');
    actualizarMiInterfaz();
});

// INICIAR Y RECIBIR CHATS (LA MAGIA)
document.getElementById('btn-add-friend').addEventListener('click', () => {
    document.getElementById('add-friend-overlay').classList.remove('hidden');
    document.getElementById('friend-id-input').value = '';
});
document.getElementById('btn-cancel-add').addEventListener('click', () => document.getElementById('add-friend-overlay').classList.add('hidden'));

document.getElementById('btn-confirm-add').addEventListener('click', () => {
    const idDestino = document.getElementById('friend-id-input').value.trim();
    if (!idDestino || idDestino === miPerfil.id_unico) return alert("ID inválido.");
    socket.emit('iniciar_chat', { id_destino: idDestino });
    document.getElementById('add-friend-overlay').classList.add('hidden');
});

// Cuando tú inicias el chat
socket.on('chat_iniciado', (data) => agregarChatUI(data));

// Cuando alguien más te inicia el chat (te llega sin agregar)
socket.on('nuevo_chat_entrante', (data) => {
    socket.emit('unirse_a_sala_entrante', { room: data.room }); // Le decimos al servidor que escuchemos la sala
    agregarChatUI(data);
});

function agregarChatUI(data) {
    if (salasAbiertas[data.room]) {
        cambiarDeChat(data.room);
        return;
    }
    salasAbiertas[data.room] = { 
        id: data.id_contacto, original_name: data.username, 
        foto: data.foto, bio: data.bio, mensajes: [] 
    };
    renderizarListaChats();
    cambiarDeChat(data.room);
}

function renderizarListaChats() {
    const container = document.getElementById('chats-list-container');
    container.innerHTML = '';
    
    Object.keys(salasAbiertas).forEach(room => {
        const amigo = salasAbiertas[room];
        const nombreMostrar = misContactosAlias[amigo.id] || amigo.original_name;
        
        const item = document.createElement('div');
        item.classList.add('chat-item');
        item.setAttribute('id', `item-${room}`);
        if(salaActiva === room) item.classList.add('active');
        
        item.innerHTML = `
            ${crearHtmlAvatar(nombreMostrar, amigo.foto)}
            <div class="chat-info">
                <div class="chat-name">${nombreMostrar}</div>
            </div>
        `;
        item.addEventListener('click', () => cambiarDeChat(room));
        container.appendChild(item);
    });
}

function cambiarDeChat(room) {
    salaActiva = room;
    const amigo = salasAbiertas[room];
    const nombreMostrar = misContactosAlias[amigo.id] || amigo.original_name;

    document.querySelectorAll('.chat-item').forEach(i => i.classList.remove('active'));
    if(document.getElementById(`item-${room}`)) document.getElementById(`item-${room}`).classList.add('active');
    
    document.getElementById('no-chat-screen').classList.add('hidden');
    document.getElementById('chat-active-screen').classList.remove('hidden');

    document.getElementById('current-chat-title').innerText = nombreMostrar;
    document.getElementById('active-chat-avatar').innerHTML = crearHtmlAvatar(nombreMostrar, amigo.foto);

    const display = document.getElementById('messages-display');
    display.innerHTML = '';
    amigo.mensajes.forEach(msg => renderizarBurbuja(msg));
    display.scrollTop = display.scrollHeight;
}

// PERFIL DEL CONTACTO (VER Y EDITAR)
document.getElementById('active-chat-header').addEventListener('click', () => {
    if(!salaActiva) return;
    const amigo = salasAbiertas[salaActiva];
    idContactoViendo = amigo.id;
    
    document.getElementById('contact-profile-avatar').innerHTML = crearHtmlAvatar(amigo.original_name, amigo.foto);
    document.getElementById('contact-profile-original-name').innerText = amigo.original_name;
    document.getElementById('contact-profile-id').innerText = `#${amigo.id}`;
    document.getElementById('contact-profile-bio').innerText = `"${amigo.bio}"`;
    
    document.getElementById('contact-alias-input').value = misContactosAlias[amigo.id] || "";
    document.getElementById('contact-profile-overlay').classList.remove('hidden');
});

document.getElementById('btn-close-contact-profile').addEventListener('click', () => {
    document.getElementById('contact-profile-overlay').classList.add('hidden');
});

document.getElementById('btn-save-contact-alias').addEventListener('click', () => {
    const alias = document.getElementById('contact-alias-input').value.trim();
    if (alias === "") {
        delete misContactosAlias[idContactoViendo];
    } else {
        misContactosAlias[idContactoViendo] = alias;
    }
    localStorage.setItem('nexdo_alias', JSON.stringify(misContactosAlias));
    document.getElementById('contact-profile-overlay').classList.add('hidden');
    
    // Refrescar la interfaz para mostrar el nuevo nombre
    renderizarListaChats();
    if(salaActiva) cambiarDeChat(salaActiva);
});

// MENSAJES Y ARCHIVOS
document.getElementById('message-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('message-input');
    const texto = input.value.trim();
    if (texto === '' || !salaActiva) return;

    socket.emit('send_message_private', { room: salaActiva, user: miPerfil.id_unico, type: 'text', content: texto });
    input.value = '';
});

document.getElementById('btn-attach-file').addEventListener('click', () => document.getElementById('chat-file-input').click());
document.getElementById('chat-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file && salaActiva) {
        const reader = new FileReader();
        reader.onload = (evt) => socket.emit('send_message_private', { room: salaActiva, user: miPerfil.id_unico, type: 'image', content: evt.target.result });
        reader.readAsDataURL(file);
        e.target.value = ''; 
    }
});

// EMOJIS NORMALES
function renderizarSelectorEmojis() {
    const picker = document.getElementById('emoji-picker');
    nexdoEmojis.forEach(emoji => {
        const btn = document.createElement('button');
        btn.classList.add('emoji-btn');
        btn.innerText = emoji;
        btn.addEventListener('click', () => {
            const input = document.getElementById('message-input');
            input.value += emoji;
            picker.classList.add('hidden');
            input.focus();
        });
        picker.appendChild(btn);
    });
}

document.getElementById('btn-toggle-emojis').addEventListener('click', () => {
    document.getElementById('emoji-picker').classList.toggle('hidden');
});

// RECIBIR MENSAJES
socket.on('receive_message_private', (data) => {
    if (salasAbiertas[data.room]) {
        salasAbiertas[data.room].mensajes.push(data);
        if (salaActiva === data.room) {
            renderizarBurbuja(data);
            const display = document.getElementById('messages-display');
            display.scrollTop = display.scrollHeight;
        }
    }
});

function renderizarBurbuja(data) {
    const display = document.getElementById('messages-display');
    const bubble = document.createElement('div');
    bubble.classList.add('msg-bubble');
    bubble.classList.add(data.user === miPerfil.id_unico ? 'sent' : 'received');
    
    let contenidoHTML = data.type === 'image' ? `<img src="${data.content}">` : `<span class="msg-text">${data.content}</span>`;
    bubble.innerHTML = `${contenidoHTML}<span class="msg-meta">${data.time}</span>`;
    display.appendChild(bubble);
}

// UTILIDADES
function actualizarMiInterfaz() {
    document.getElementById('my-profile-name').innerText = miPerfil.username;
    document.getElementById('my-profile-id').innerText = `#${miPerfil.id_unico}`;
    document.getElementById('my-avatar-container').innerHTML = crearHtmlAvatar(miPerfil.username, miPerfil.foto);
}

function crearHtmlAvatar(nombre, fotoBase64) {
    if (fotoBase64) return `<div class="avatar-circle"><img src="${fotoBase64}" alt="avatar"></div>`;
    const inicial = nombre ? nombre.charAt(0).toUpperCase() : '?';
    return `<div class="avatar-circle">${inicial}</div>`;
}