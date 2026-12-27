import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ChatScreen } from '../../screens/call/Chat';

// A call opens as its chat: the request and every call that continues it.
export default function CallScreen() {
  const { id, schedule } = useLocalSearchParams<{ id: string; schedule?: string }>();
  return <ChatScreen id={String(id)} wantSchedule={schedule === '1'} />;
}
