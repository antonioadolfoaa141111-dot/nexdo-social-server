from flask import Flask, render_template, request
from flask_socketio import SocketIO, emit, join_room
from datetime import datetime

app = Flask(__name__)
app.config['SECRET_KEY'] = 'nexdo_social_secret_2026'
socketio = SocketIO(app, cors_allowed_origins="*")

usuarios_registrados = {}
sid_a_id = {}
id_a_sid = {}
contador_usuarios = 1

def generar_id():
    global contador_usuarios
    while True:
        nid = str(contador_usuarios).zfill(5)
        contador_usuarios += 1
        if nid not in usuarios_registrados:
            return nid

@app.route('/')
def index():
    return render_template('index.html')

@socketio.on('registrar_nuevo')
def registrar_nuevo(data):
    sid = request.sid
    nid = generar_id()
    user_data = {
        "username": data['username'],
        "id_unico": nid,
        "foto": data.get('foto', None),
        "bio": data.get('bio', "¡Hola! Estoy usando Nexdo Social.")
    }
    usuarios_registrados[nid] = user_data
    sid_a_id[sid] = nid
    id_a_sid[nid] = sid
    emit('login_exitoso', user_data)

@socketio.on('recuperar_cuenta')
def recuperar_cuenta(data):
    sid = request.sid
    nid = data['id_unico']
    if nid in usuarios_registrados:
        sid_a_id[sid] = nid
        id_a_sid[nid] = sid
        emit('login_exitoso', usuarios_registrados[nid])
    else:
        emit('error_sistema', {"mensaje": "Ese ID no existe en el servidor."})

@socketio.on('actualizar_perfil')
def actualizar_perfil(data):
    sid = request.sid
    if sid in sid_a_id:
        nid = sid_a_id[sid]
        if 'username' in data: usuarios_registrados[nid]['username'] = data['username']
        if 'foto' in data: usuarios_registrados[nid]['foto'] = data['foto']
        if 'bio' in data: usuarios_registrados[nid]['bio'] = data['bio']
        emit('perfil_actualizado', usuarios_registrados[nid])

@socketio.on('iniciar_chat')
def iniciar_chat(data):
    sid = request.sid
    id_destino = data['id_destino']
    if sid not in sid_a_id: return
    
    id_origen = sid_a_id[sid]
    
    if id_destino in usuarios_registrados:
        ids = sorted([id_origen, id_destino])
        sala = f"room_{ids[0]}_{ids[1]}"
        join_room(sala)
        
        # Le enviamos la info al que inició el chat
        user_destino = usuarios_registrados[id_destino]
        emit('chat_iniciado', {
            "room": sala, "id_contacto": id_destino, 
            "username": user_destino['username'], "foto": user_destino['foto'], "bio": user_destino['bio']
        })
        
        # Forzamos al destinatario a recibir el chat si está conectado
        if id_destino in id_a_sid:
            user_origen = usuarios_registrados[id_origen]
            emit('nuevo_chat_entrante', {
                "room": sala, "id_contacto": id_origen,
                "username": user_origen['username'], "foto": user_origen['foto'], "bio": user_origen['bio']
            }, to=id_a_sid[id_destino])
    else:
        emit('error_sistema', {"mensaje": "El ID ingresado no existe."})

@socketio.on('unirse_a_sala_entrante')
def unirse_entrante(data):
    join_room(data['room'])

@socketio.on('send_message_private')
def send_msg(data):
    data['time'] = datetime.now().strftime('%H:%M')
    emit('receive_message_private', data, to=data['room'])

@socketio.on('disconnect')
def disconnect():
    sid = request.sid
    if sid in sid_a_id:
        nid = sid_a_id[sid]
        del sid_a_id[sid]
        if nid in id_a_sid:
            del id_a_sid[nid]

if __name__ == '__main__':
    socketio.run(app, debug=True, host='0.0.0.0', port=5000)