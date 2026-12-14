import { Image, type ColorValue } from 'react-native';
import assetHome from '../../assets/ui/home.png';
import assetStudents from '../../assets/ui/students.png';
import assetCalendar from '../../assets/ui/calendar.png';
import assetWallet from '../../assets/ui/wallet.png';
import assetMore from '../../assets/ui/more.png';
import assetChart from '../../assets/ui/chart.png';
import assetDue from '../../assets/ui/due.png';
import assetBell from '../../assets/ui/bell.png';
import assetPlus from '../../assets/ui/plus.png';
import assetSearch from '../../assets/ui/search.png';
import assetChevron from '../../assets/ui/chevron.png';
import assetBack from '../../assets/ui/back.png';
import assetCheck from '../../assets/ui/check.png';
import assetEye from '../../assets/ui/eye.png';
import assetEyeOff from '../../assets/ui/eye-off.png';
import assetCap from '../../assets/ui/cap.png';
import assetPhone from '../../assets/ui/phone.png';
import assetMessage from '../../assets/ui/message.png';
import assetWhatsapp from '../../assets/ui/whatsapp.png';
import assetEdit from '../../assets/ui/edit.png';

// Local vector-derived assets work offline and in the installed dev client.
const icons = {
  home: assetHome,
  students: assetStudents,
  calendar: assetCalendar,
  wallet: assetWallet,
  more: assetMore,
  chart: assetChart,
  due: assetDue,
  bell: assetBell,
  plus: assetPlus,
  search: assetSearch,
  chevron: assetChevron,
  back: assetBack,
  check: assetCheck,
  eye: assetEye,
  'eye-off': assetEyeOff,
  cap: assetCap,
  phone: assetPhone,
  message: assetMessage,
  whatsapp: assetWhatsapp,
  edit: assetEdit,
};
export type IconName = keyof typeof icons;

export function Icon({
  name,
  size = 21,
  color,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
}) {
  return (
    <Image
      accessible={false}
      source={icons[name]}
      style={{ height: size, width: size, tintColor: color }}
    />
  );
}
