# Approved UI/UX Design

This is the approved target, not a completion report. See [PROGRESS.md](PROGRESS.md) for verified coverage.

The attached TutorFlow mobile UI reference image is the officially approved visual direction for this project.

Treat this image as the primary design reference. Do not replace it with a generic dashboard template or introduce an unrelated visual identity.

The application must have a premium, modern, dark, sea-green productivity application aesthetic.

### Visual Direction

- Deep dark teal-black backgrounds
- Sea-green and emerald primary accents
- Subtle teal gradients
- Soft, layered surfaces
- Minimal borders
- Rounded modern cards
- Clean typography
- Modern outline and duotone icons
- Consistent visual hierarchy
- Generous spacing
- Native mobile interaction patterns
- Subtle wave-inspired visual elements on onboarding and authentication screens

Avoid excessive glassmorphism, heavy shadows, distracting gradients, unnecessary decoration, and overly saturated neon colors.

### Design Tokens

Use the following as initial design tokens and refine them to closely match the approved reference.

```text
Background:          #061312
Surface:             #0C1D1B
Elevated Surface:    #122724
Primary:             #19D9B1
Primary Dark:        #0B9F85
Primary Light:       #5CE8CD
Primary Muted:       #103D35
Border:              #1C3530

Text Primary:        #F2F8F6
Text Secondary:      #A0B8B2
Text Muted:          #708A84

Success:             #24D6A1
Warning:             #F4B860
Error:               #F26D78
Information:         #60A5FA
```

Create semantic theme tokens rather than hardcoding colors throughout components.

### Typography

Use Inter or a visually equivalent lightweight, modern sans-serif typeface.

Typography scale:

```text
Display:       32
Heading 1:     28
Heading 2:     24
Heading 3:     20
Title:         18
Body:          16
Body Small:    14
Caption:       12
```

Use native density-independent units and respect system font scaling.

### Spacing and Layout

Use a consistent 4-point/8-point spacing system.

```text
4, 8, 12, 16, 20, 24, 32, 40, 48
```

- Standard horizontal screen padding: 20
- Card padding: 16–20
- Card radius: 16–20
- Button radius: 12–16
- Minimum interactive touch target: 44–48
- Proper safe-area handling
- Responsive layouts across small and large phones
- Keyboard-aware forms
- Tablet-compatible layouts where practical

### Icons

Use Lucide React Native as the primary icon system.

- Consistent stroke widths
- Consistent icon sizes
- Rounded visual appearance
- Active icons highlighted using sea-green
- Inactive icons use muted foreground colors
- Avoid emoji as functional navigation icons

### Animations and Transitions

Use React Native Reanimated and Gesture Handler for smooth, native-feeling interactions.

Implement:

- Smooth screen transitions
- Shared layout transitions where supported
- Animated bottom tab indicators
- Card press feedback
- Button press animations
- Animated progress indicators
- Expandable cards
- Smooth calendar transitions
- Animated segmented controls
- Bottom sheet transitions
- Skeleton loading animations
- Animated chart transitions
- Swipe gestures where appropriate
- Subtle haptic feedback
- Smooth success and error feedback

Use approximately 150–300ms transitions for common interactions. Prefer spring-based animation for natural interactive movement.

Target smooth 60 FPS interaction on typical supported devices.

Respect reduced-motion accessibility preferences.

Animations must not delay local database writes or block essential user actions.

### Theme Support

- Dark theme is the primary and default theme.
- Implement a consistent light theme.
- Support system theme selection.
- Persist the selected theme.
- Ensure accessible contrast in both themes.

The [approved image](design/tutorflow-approved-ui.png) is the primary visual reference. The current compatibility screen is a test harness only.
