import React from 'react';
import { Pressable, View } from 'react-native';
import { useApp } from '../lib/state';
import { AVATARS } from '../lib/avatar';
import { shadow, tap } from './kit';
import { Icon } from './icons';

export function AvatarGrid({ onPick, current }: { onPick: (icon: string) => void; current?: string | null }) {
  const { t } = useApp();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
      {AVATARS.map((icon) => {
        const sel = icon === current;
        return (
          <Pressable key={icon} onPress={() => { tap(); onPick(icon); }}
            style={{ width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? t.text : t.surface, borderWidth: sel ? 0 : 1, borderColor: t.line, ...shadow(t) }}>
            <Icon name={icon} size={30} color={sel ? t.bg : t.text} />
          </Pressable>
        );
      })}
    </View>
  );
}
