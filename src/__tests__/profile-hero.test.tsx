import { render } from '@testing-library/react-native';
import { Image } from 'expo-image';

import { ProfileHero } from '@/components/profile-hero';

const blurred = (avatarUri: string | null) =>
  render(<ProfileHero avatarUri={avatarUri} name="Robert" />)
    .UNSAFE_getAllByType(Image)
    .filter((i) => i.props.blurRadius)
    .map((i) => i.props.source.uri);

it('takes the cover from the photo the person chose, blurred', () => {
  expect(blurred('https://x/me.jpg')).toEqual(['https://x/me.jpg']);
});

it('is a plain colour without a photo, never art they did not pick', () => {
  expect(
    render(<ProfileHero avatarUri={null} name="Robert" />).UNSAFE_queryAllByType(Image),
  ).toEqual([]);
});
