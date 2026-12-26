import { fireEvent, render, screen } from '@testing-library/react-native';
import TimeEntry from '../components/TimeEntry';

const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const saved = (minutes: string, seconds: string, initial: number | null = null) => {
  const onSave = jest.fn();
  render(<TimeEntry initial={initial} onSave={onSave} />);
  type('Minutes', minutes);
  type('Seconds', seconds);
  fireEvent.press(screen.getByText('Save Cold One Time'));
  screen.queryByText('Put in a time first.');
  return onSave.mock.calls[0]?.[0];
};

it.each([
  ['5', '30', 330], ['5', '', 300], ['', '45', 45],
  ['', '90', 90], ['5', '75', 375], // nothing is quietly cut down to 59
  ['1a', '-5', 65], ['4.', '', 240],
])('reads %s min %s sec', (minutes, seconds, total) => {
  expect(saved(minutes, seconds)).toBe(total);
});

it('asks for a time instead of saving nothing', () => {
  expect(saved('', '')).toBeUndefined();
  screen.getByText('Put in a time first.');
  type('Minutes', '4');
  expect(screen.queryByText('Put in a time first.')).toBeNull();
});

it('starts from the time you already have', () => {
  render(<TimeEntry initial={305} onSave={jest.fn()} />);
  expect(screen.getByLabelText('Minutes').props.value).toBe('5');
  expect(screen.getByLabelText('Seconds').props.value).toBe('05');
});
