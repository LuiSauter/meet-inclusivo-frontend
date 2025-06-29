import {
  StreamVideoClient,
  StreamVideo,
  StreamCall,
  CallControls,
  SpeakerLayout,
  StreamTheme,
  useCallStateHooks,
  CallingState,
  User,
} from '@stream-io/video-react-sdk';
import '@stream-io/video-react-sdk/dist/css/styles.css';
import './index.css';
import { useEffect } from 'react';

const apiKey = 'zhs2mqjrr9pq';
const token =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyX2lkIjoibHVpc2F1dGVyIn0.TTKqSwc8lbUj9Q2XfPWaIS3NgPG_I4M8f13SET1v8rI';
const userId = 'luisauter';
const callId = 'default_157f1c9f-4e74-471e-9ecc-6a14376dbd93';

const user: User = {
  id: userId,
  name: 'Luis Gabriel Janco',
  image: `https://getstream.io/random_svg/?id=${userId}&name=${userId}`,
};

const client = new StreamVideoClient({ apiKey, user, token });
const call: StreamCall = client.call('default', callId);
call.join({ create: true });

export default function App() {
  return (
    <StreamVideo client={client}>
      <StreamCall call={call}>
        <UI />
      </StreamCall>
    </StreamVideo>
  );
}

function UI() {
  const { useCallCallingState } = useCallStateHooks();
  const callingState = useCallCallingState();

  useEffect(() => {
    if (callingState === CallingState.JOINED) {
      startFrameCapture();
    }
  }, [callingState]);

  async function startFrameCapture() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });

      const video = document.createElement('video');
      video.srcObject = stream;
      video.play();

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      const sendFrame = async () => {
        if (!ctx || video.readyState < 2) return;

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(async (blob) => {
          if (!blob) return;

          const formData = new FormData();
          formData.append('frame', blob, 'frame.jpg');

          try {
            // mostrar en un objecto todos los datos de un frame
            console.log('Enviando frame:', {
              width: canvas.width,
              height: canvas.height,
              size: blob.size,
              type: blob.type,
              url: URL.createObjectURL(blob),
            });
            // await fetch('http://localhost:3000/process-frame', {
            //   method: 'POST',
            //   body: formData,
            // });
          } catch (error) {
            console.error('Error sending frame:', error);
          }
        }, 'image/jpeg', 0.6);
      };

      // Enviar un frame cada 500ms (2 fps)
      setInterval(sendFrame, 300);
    } catch (err) {
      console.error('Error al capturar cámara:', err);
    }
  }

  if (callingState !== CallingState.JOINED) return <div>Cargando llamada…</div>;

  return (
    <StreamTheme>
      <SpeakerLayout participantsBarPosition="bottom" />
      <CallControls />
    </StreamTheme>
  );
}
