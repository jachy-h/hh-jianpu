import { LabHeader } from '../components/Labs/LabHeader';
import { ReadingPractice } from '../features/labs/ReadingPractice';

export default function ReadingPage() {
  return <main className="reading">
    <LabHeader title="五线谱视谱练习" />
    <ReadingPractice />
  </main>;
}
