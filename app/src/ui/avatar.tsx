import React from 'react';
import { Pressable, View } from 'react-native';
import { useApp } from '../lib/state';
import { AVATARS } from '../lib/avatar';
import { tap } from './kit';
import { Icon } from './icons';
import { Glass } from './glass';

export function AvatarGrid({ onPick, current }: { onPick: (icon: string) => void; current?: string | null }) {
  const { t } = useApp();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
      {AVATARS.map((icon) => {
        const sel = icon === current;
        return (
          <Pressable key={icon} onPress={() => { tap(); onPick(icon); }} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.93 : 1 }] })}>
            <Glass interactive tint={sel ? t.text : undefined} style={{ width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={30} color={sel ? t.bg : t.text} />
            </Glass>
          </Pressable>
        );
      })}
    </View>
  );
}
