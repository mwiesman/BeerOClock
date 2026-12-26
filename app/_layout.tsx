import { Stack, useRouter } from 'expo-router';
import { Platform, Pressable, View, StyleSheet } from 'react-native';
import { colors } from '../src/theme';

export default function RootLayout() {
  const router = useRouter();

  const stack = (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.brown },
        headerTintColor: colors.cream,
        headerTitleStyle: { fontWeight: 'bold' },
        contentStyle: { backgroundColor: colors.cream },
        headerBackTitle: '',
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerShown: false,
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="home"
        options={{
          title: "Beer O'Clock",
          headerBackVisible: false,
          gestureEnabled: false,
          headerRight: () => (
            <Pressable onPress={() => router.push('/settings')} hitSlop={8}>
              <View style={headerStyles.gearIcon}>
                <View style={headerStyles.gearCenter} />
                <View style={[headerStyles.gearTooth, { top: -2 }]} />
                <View style={[headerStyles.gearTooth, { bottom: -2 }]} />
                <View style={[headerStyles.gearTooth, { left: -2, top: 4, transform: [{ rotate: '90deg' }] }]} />
                <View style={[headerStyles.gearTooth, { right: -2, top: 4, transform: [{ rotate: '90deg' }] }]} />
              </View>
            </Pressable>
          ),
        }}
      />
      <Stack.Screen name="timer" options={{ title: 'Time a Cold One' }} />
      <Stack.Screen name="recipes" options={{ title: 'Recipes' }} />
      <Stack.Screen name="recipe/[id]" options={{ title: 'Recipe' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen
        name="cook-timer"
        options={{
          title: 'Grill Time',
          // Leaving mid-cook goes through Quit, which asks first.
          headerBackVisible: false,
          headerLeft: () => null,
          gestureEnabled: false,
        }}
      />
    </Stack>
  );

  // On a computer, keep the app phone-shaped instead of stretching it.
  if (Platform.OS !== 'web') return stack;
  return (
    <View style={webStyles.page}>
      <View style={webStyles.phone}>{stack}</View>
    </View>
  );
}

const webStyles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.brown,
  },
  phone: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    overflow: 'hidden',
  },
});

const headerStyles = StyleSheet.create({
  gearIcon: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    // Phones add this space themselves; browsers don't.
    marginRight: Platform.OS === 'web' ? 16 : 0,
  },
  gearCenter: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2.5,
    borderColor: colors.cream,
    backgroundColor: 'transparent',
  },
  gearTooth: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: 1,
    backgroundColor: colors.cream,
  },
});
