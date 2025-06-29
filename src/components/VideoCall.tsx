import React, { useEffect, useRef, useState, type JSX } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import AgoraRTM from 'agora-rtm-sdk'; // Ensure you have @types/agora-rtm-sdk installed
import { IAgoraRTCClient, IAgoraRTCRemoteUser, IAgoraRTCRtpTransceiver, IAgoraRTMChannel, IAgoraRTMClient } from 'agora-rtm-sdk'; // Import specific types

const APP_ID: string = "6c6defc43daf4d4ebbf76b35e8d7289b"; // **IMPORTANT: Replace with your Agora App ID**

// Type definitions for WebRTC server configuration
interface IceServer {
  urls: string | string[];
}

interface RTCIceServers {
  iceServers: IceServer[];
}

const servers: RTCIceServers = {
  iceServers: [
    {
      urls: ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302']
    }
  ]
};

// Type definition for media constraints
interface MediaConstraints {
  video: {
    width: { min: number; ideal: number; max: number; };
    height: { min: number; ideal: number; max: number; };
  };
  audio: boolean;
}

const constraints: MediaConstraints = {
  video: {
    width: { min: 640, ideal: 1920, max: 1920 },
    height: { min: 480, ideal: 1080, max: 1080 },
  },
  audio: true
};

// Type definitions for RTM messages
interface PeerMessage {
  type: 'offer' | 'answer' | 'candidate';
  offer?: RTCSessionDescriptionInit;
  answer?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

function VideoCall(): JSX.Element {
  const { roomId } = useParams<{ roomId: string }>(); // Specify type for useParams
  const navigate = useNavigate();

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micEnabled, setMicEnabled] = useState<boolean>(true);
  const [cameraEnabled, setCameraEnabled] = useState<boolean>(true);

  // Use useRef to hold mutable objects that don't trigger re-renders
  const client = useRef<IAgoraRTMClient | null>(null);
  const channel = useRef<IAgoraRTMChannel | null>(null);
  const peerConnection = useRef<RTCPeerConnection | null>(null);
  const uid = useRef<string>(String(Math.floor(Math.random() * 10000)));

  useEffect(() => {
    const init = async () => {
      client.current = AgoraRTM.createInstance(APP_ID);
      await client.current.login({ uid: uid.current, token: null });

      channel.current = client.current.createChannel(roomId!); // roomId is guaranteed by react-router
      await channel.current.join();

      channel.current.on('MemberJoined', handleUserJoined);
      channel.current.on('MemberLeft', handleUserLeft);
      client.current.on('MessageFromPeer', handleMessageFromPeer);

      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        setLocalStream(stream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      } catch (error) {
        console.error("Error accessing media devices:", error);
        alert("Failed to get camera/mic access. Please check permissions.");
        navigate('/'); // Redirect to lobby if media access fails
      }
    };

    init();

    // Cleanup function when component unmounts or roomId changes
    return () => {
      leaveChannel();
    };
  }, [roomId, navigate]); // Add navigate to dependency array as it's from hook

  const handleUserLeft = (MemberId: string) => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.style.display = 'none';
      remoteVideoRef.current.srcObject = null; // Clear srcObject
    }
    if (localVideoRef.current) {
      localVideoRef.current.classList.remove('smallFrame');
    }
    setRemoteStream(null);
    if (peerConnection.current) {
        peerConnection.current.close();
        peerConnection.current = null; // Clear peer connection
    }
  };

  const handleMessageFromPeer = async (message: { text: string }, MemberId: string) => {
    try {
      const parsedMessage: PeerMessage = JSON.parse(message.text);

      if (parsedMessage.type === 'offer' && parsedMessage.offer) {
        await createAnswer(MemberId, parsedMessage.offer);
      } else if (parsedMessage.type === 'answer' && parsedMessage.answer) {
        await addAnswer(parsedMessage.answer);
      } else if (parsedMessage.type === 'candidate' && parsedMessage.candidate) {
        if (peerConnection.current) {
          try {
            await peerConnection.current.addIceCandidate(parsedMessage.candidate);
          } catch (e) {
            console.error("Error adding received ICE candidate:", e);
            // This error can happen if candidate arrives before remote description is set
            // or if the candidate is invalid. Can be ignored in some cases.
          }
        }
      }
    } catch (error) {
      console.error("Error parsing message from peer:", error);
    }
  };

  const handleUserJoined = async (MemberId: string) => {
    console.log('A new user joined the channel:', MemberId);
    await createOffer(MemberId);
  };

  const createPeerConnection = async (MemberId: string) => {
    peerConnection.current = new RTCPeerConnection(servers);

    const newRemoteStream = new MediaStream();
    setRemoteStream(newRemoteStream);
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = newRemoteStream;
      remoteVideoRef.current.style.display = 'block';
    }

    if (localVideoRef.current) {
      localVideoRef.current.classList.add('smallFrame');
    }

    // Ensure localStream exists before adding tracks
    if (!localStream) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        setLocalStream(stream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      } catch (error) {
        console.error("Error getting local stream for peer connection:", error);
        return; // Exit if stream not available
      }
    }

    if (localStream) {
      localStream.getTracks().forEach((track: MediaStreamTrack) => {
        peerConnection.current?.addTrack(track, localStream);
      });
    }

    peerConnection.current.ontrack = (event: RTCTrackEvent) => {
      event.streams[0].getTracks().forEach((track: MediaStreamTrack) => {
        newRemoteStream.addTrack(track);
      });
    };

    peerConnection.current.onicecandidate = async (event: RTCPeerConnectionIceEvent) => {
      if (event.candidate) {
        // Send ICE candidate to peer
        await client.current?.sendMessageToPeer(
          { text: JSON.stringify({ type: 'candidate', candidate: event.candidate }) },
          MemberId
        );
      }
    };
  };

  const createOffer = async (MemberId: string) => {
    await createPeerConnection(MemberId);
    if (!peerConnection.current) return;

    const offer = await peerConnection.current.createOffer();
    await peerConnection.current.setLocalDescription(offer);

    await client.current?.sendMessageToPeer(
      { text: JSON.stringify({ type: 'offer', offer: offer }) },
      MemberId
    );
  };

  const createAnswer = async (MemberId: string, offer: RTCSessionDescriptionInit) => {
    await createPeerConnection(MemberId);
    if (!peerConnection.current) return;

    await peerConnection.current.setRemoteDescription(offer);
    const answer = await peerConnection.current.createAnswer();
    await peerConnection.current.setLocalDescription(answer);

    await client.current?.sendMessageToPeer(
      { text: JSON.stringify({ type: 'answer', answer: answer }) },
      MemberId
    );
  };

  const addAnswer = async (answer: RTCSessionDescriptionInit) => {
    if (peerConnection.current && !peerConnection.current.currentRemoteDescription) {
      await peerConnection.current.setRemoteDescription(answer);
    }
  };

  const leaveChannel = async () => {
    if (channel.current) {
      await channel.current.leave();
    }
    if (client.current) {
      await client.current.logout();
    }
    if (localStream) {
      localStream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
    }
    if (peerConnection.current) {
      peerConnection.current.close();
      peerConnection.current = null; // Explicitly nullify for cleanup
    }
    navigate('/'); // Redirect to lobby after leaving
  };

  const toggleCamera = async () => {
    if (localStream) {
      const videoTrack = localStream.getTracks().find(track => track.kind === 'video');
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setCameraEnabled(videoTrack.enabled);
      }
    }
  };

  const toggleMic = async () => {
    if (localStream) {
      const audioTrack = localStream.getTracks().find(track => track.kind === 'audio');
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setMicEnabled(audioTrack.enabled);
      }
    }
  };

  return (
    <div id="videos">
      <video
        className={`video-player ${remoteStream ? 'smallFrame' : ''}`}
        id="user-1"
        ref={localVideoRef}
        autoPlay
        playsInline
      ></video>
      <video
        className="video-player"
        id="user-2"
        ref={remoteVideoRef}
        autoPlay
        playsInline
        style={{ display: remoteStream ? 'block' : 'none' }}
      ></video>

      <div id="controls">
        <div
          className="control-container"
          id="camera-btn"
          onClick={toggleCamera}
          style={{ backgroundColor: cameraEnabled ? 'rgb(179, 102, 249, .9)' : 'rgb(255, 80, 80)' }}
        >
          <img src="/icons/camera.png" alt="Camera" />
        </div>

        <div
          className="control-container"
          id="mic-btn"
          onClick={toggleMic}
          style={{ backgroundColor: micEnabled ? 'rgb(179, 102, 249, .9)' : 'rgb(255, 80, 80)' }}
        >
          <img src="/icons/mic.png" alt="Mic" />
        </div>

        <div className="control-container" id="leave-btn" onClick={leaveChannel}>
          <img src="/icons/phone.png" alt="Leave" />
        </div>
      </div>
    </div>
  );
}

export default VideoCall;