import { Feather, Ionicons } from '@expo/vector-icons';

// Feather line icons on both platforms, so iOS and Android render identically
// and tint to any theme color. Add glyphs here as icons are adopted.
const GLYPHS = {
  magnifyingglass: 'search',
  xmark: 'x',
  calendar: 'calendar',
  'chevron.right': 'chevron-right',
  'chevron.left': 'chevron-left',
  'chevron.down': 'chevron-down',
  film: 'film',
  'book.closed': 'book-open',
  'person.2': 'users',
  pencil: 'edit-2',
  heart: 'heart',
  bubble: 'message-circle',
  ellipsis: 'more-horizontal',
  bell: 'bell',
  'paperplane.fill': 'send',
  checkmark: 'check',
  'arrow.uturn': 'rotate-ccw',
  'line.3.horizontal.decrease': 'filter',
  'info.circle': 'info',
  'rectangle.stack.fill': 'layers',
  'person.crop.circle': 'user',
  'arrow.down': 'arrow-down',
  camera: 'camera',
  plus: 'plus',
  bookmark: 'bookmark',
  star: 'star',
  'square.and.arrow.up': 'share',
  'doc.on.doc': 'copy',
  trash: 'trash-2',
  flag: 'flag',
  nosign: 'slash',
} as const;

export type IconName = keyof typeof GLYPHS | 'books.vertical';

type Props = {
  name: IconName;
  size: number;
  tintColor: string;
};

export function IconSymbol({ name, size, tintColor }: Props) {
  // Decoration: the control around it carries the label, and a screen reader
  // would otherwise read the icon font's private glyph after it.
  const hidden = {
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no',
  } as const;
  // Feather has no shelf of books.
  if (name === 'books.vertical') {
    return <Ionicons name="library-outline" size={size} color={tintColor} {...hidden} />;
  }
  return <Feather name={GLYPHS[name]} size={size} color={tintColor} {...hidden} />;
}
