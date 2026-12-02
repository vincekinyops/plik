/**
 * The app's icons: Phosphor (MIT, drawn with react-native-svg), the same on iPhone and Android. Duotone by
 * default: a line icon with a soft tinted fill. Screens use the names below, never Phosphor names.
 * Each icon is imported from its own file so the bundle holds only these, not all 1,500.
 */
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';
import type { Icon as PhosphorIcon, IconWeight } from 'phosphor-react-native';
import { ArrowClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowClockwise';
import { ArrowDownLeftIcon } from 'phosphor-react-native/src/icons/ArrowDownLeft';
import { ArrowUpRightIcon } from 'phosphor-react-native/src/icons/ArrowUpRight';
import { BankIcon } from 'phosphor-react-native/src/icons/Bank';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { BuildingsIcon } from 'phosphor-react-native/src/icons/Buildings';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CalendarDotsIcon } from 'phosphor-react-native/src/icons/CalendarDots';
import { CameraIcon } from 'phosphor-react-native/src/icons/Camera';
import { CaretDownIcon } from 'phosphor-react-native/src/icons/CaretDown';
import { CaretLeftIcon } from 'phosphor-react-native/src/icons/CaretLeft';
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle';
import { CircleHalfIcon } from 'phosphor-react-native/src/icons/CircleHalf';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { CopyIcon } from 'phosphor-react-native/src/icons/Copy';
import { CreditCardIcon } from 'phosphor-react-native/src/icons/CreditCard';
import { DeviceMobileIcon } from 'phosphor-react-native/src/icons/DeviceMobile';
import { DotsThreeCircleIcon } from 'phosphor-react-native/src/icons/DotsThreeCircle';
import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { EnvelopeIcon } from 'phosphor-react-native/src/icons/Envelope';
import { ExportIcon } from 'phosphor-react-native/src/icons/Export';
import { FilePdfIcon } from 'phosphor-react-native/src/icons/FilePdf';
import { FileTextIcon } from 'phosphor-react-native/src/icons/FileText';
import { FolderIcon } from 'phosphor-react-native/src/icons/Folder';
import { FolderPlusIcon } from 'phosphor-react-native/src/icons/FolderPlus';
import { GearSixIcon } from 'phosphor-react-native/src/icons/GearSix';
import { HashIcon } from 'phosphor-react-native/src/icons/Hash';
import { ImagesIcon } from 'phosphor-react-native/src/icons/Images';
import { InfoIcon } from 'phosphor-react-native/src/icons/Info';
import { LockIcon } from 'phosphor-react-native/src/icons/Lock';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { NoteIcon } from 'phosphor-react-native/src/icons/Note';
import { PaperPlaneTiltIcon } from 'phosphor-react-native/src/icons/PaperPlaneTilt';
import { PaperclipIcon } from 'phosphor-react-native/src/icons/Paperclip';
import { PencilSimpleIcon } from 'phosphor-react-native/src/icons/PencilSimple';
import { PlusIcon } from 'phosphor-react-native/src/icons/Plus';
import { QrCodeIcon } from 'phosphor-react-native/src/icons/QrCode';
import { ScanIcon } from 'phosphor-react-native/src/icons/Scan';
import { ScanSmileyIcon } from 'phosphor-react-native/src/icons/ScanSmiley';
import { ShieldCheckIcon } from 'phosphor-react-native/src/icons/ShieldCheck';
import { ShoppingBagIcon } from 'phosphor-react-native/src/icons/ShoppingBag';
import { SignOutIcon } from 'phosphor-react-native/src/icons/SignOut';
import { SkipForwardIcon } from 'phosphor-react-native/src/icons/SkipForward';
import { SparkleIcon } from 'phosphor-react-native/src/icons/Sparkle';
import { TagIcon } from 'phosphor-react-native/src/icons/Tag';
import { TextAaIcon } from 'phosphor-react-native/src/icons/TextAa';
import { TrashIcon } from 'phosphor-react-native/src/icons/Trash';
import { TrayIcon } from 'phosphor-react-native/src/icons/Tray';
import { UserCircleIcon } from 'phosphor-react-native/src/icons/UserCircle';
import { WalletIcon } from 'phosphor-react-native/src/icons/Wallet';
import { WarningIcon } from 'phosphor-react-native/src/icons/Warning';
import { WarningCircleIcon } from 'phosphor-react-native/src/icons/WarningCircle';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import { XCircleIcon } from 'phosphor-react-native/src/icons/XCircle';
import { useTheme } from '@/lib/theme';

/** Icon, plus its own weight when duotone looks wrong (thin arrows, ticks and crosses read better bold). */
const ICONS = {
  income: [ArrowDownLeftIcon, 'bold'],
  expense: [ArrowUpRightIcon, 'bold'],
  sale: [ShoppingBagIcon],
  camera: [CameraIcon],
  library: [ImagesIcon],
  calendar: [CalendarBlankIcon],
  back: [CaretLeftIcon, 'bold'],
  forward: [CaretRightIcon, 'bold'],
  down: [CaretDownIcon, 'bold'],
  settings: [GearSixIcon],
  search: [MagnifyingGlassIcon],
  close: [XIcon, 'bold'],
  clear: [XCircleIcon, 'fill'],
  attach: [PaperclipIcon],
  check: [CheckIcon, 'bold'],
  done: [CheckCircleIcon, 'fill'],
  trash: [TrashIcon],
  copy: [CopyIcon],
  pdf: [FilePdfIcon],
  bell: [BellIcon],
  lock: [LockIcon],
  faceid: [ScanSmileyIcon],
  shield: [ShieldCheckIcon],
  plus: [PlusIcon, 'bold'],
  bills: [CalendarDotsIcon],
  warning: [WarningIcon],
  error: [WarningCircleIcon],
  info: [InfoIcon],
  appearance: [CircleHalfIcon],
  textSize: [TextAaIcon],
  signOut: [SignOutIcon],
  person: [UserCircleIcon],
  mail: [EnvelopeIcon],
  edit: [PencilSimpleIcon],
  office: [BuildingsIcon],
  card: [CreditCardIcon],
  number: [HashIcon],
  note: [NoteIcon],
  doc: [FileTextIcon],
  clock: [ClockIcon],
  empty: [TrayIcon],
  skip: [SkipForwardIcon],
  download: [DownloadSimpleIcon],
  share: [ExportIcon],
  scan: [ScanIcon],
  tag: [TagIcon],
  qr: [QrCodeIcon],
  bank: [BankIcon],
  send: [PaperPlaneTiltIcon],
  wallet: [WalletIcon],
  cleanup: [SparkleIcon],
  refresh: [ArrowClockwiseIcon, 'bold'],
  phone: [DeviceMobileIcon],
  folder: [FolderIcon],
  newFolder: [FolderPlusIcon],
  more: [DotsThreeCircleIcon],
} as const satisfies Record<string, readonly [PhosphorIcon, IconWeight?]>;

export type IconName = keyof typeof ICONS;

/** Phosphor draws inside a margin; SF Symbols (which the sizes were tuned for) fill their box. */
const FIT = 1.15;

export function Icon({
  name,
  size = 20,
  color,
  weight,
  style,
}: {
  name: IconName;
  size?: number;
  color?: ColorValue;
  /** Overrides the icon's own weight. */
  weight?: IconWeight;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const [Glyph, own = 'duotone'] = ICONS[name] as readonly [PhosphorIcon, IconWeight?];
  return <Glyph size={Math.round(size * FIT * t.scale)} color={(color ?? t.text) as string} weight={weight ?? own} style={style} />;
}
