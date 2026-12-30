import { SERVICE_REWARDS, type StarterTask } from '../types';

export function formatPointsArabic(count: number): string {
  const n = Math.max(0, Math.floor(count));
  if (n === 1) return 'نقطة واحدة';
  if (n === 2) return 'نقطتين';
  if (n >= 3 && n <= 10) return `${n} نقاط`;
  return `${n} نقطة`;
}

export function getStarterTaskDescription(
  task: StarterTask,
  liveReward: number,
): string {
  const rewardText = formatPointsArabic(liveReward);
  switch (task.id) {
    case 'starter_view_1':
      return `شاهد العرض الرسمي لمدة ${task.durationSeconds} ثانية على الأقل لكسب ${rewardText} مباشرة.`;
    case 'starter_view_2':
      return `شاهد الفيديو المدمج لمدة ${task.durationSeconds} ثانية وأضف ${rewardText} إلى رصيدك.`;
    case 'starter_like_1':
      return `شاهد الفيديو لمدة ${task.durationSeconds} ثانية ثم ضع إعجاباً على يوتيوب وأكّد لكسب ${rewardText}.`;
    case 'starter_like_2':
      return `شاهد المقطع لمدة ${task.durationSeconds} ثانية وادعمه بإعجابك لتحصل على ${rewardText} فوراً.`;
    default:
      return task.description;
  }
}

export const STARTER_TASKS: StarterTask[] = [
  {
    id: 'starter_view_1',
    title: 'دليل تضمين مشغل يوتيوب الاحترافي للمبدعين',
    channel: 'YouTube Developers',
    type: 'views',
    reward: SERVICE_REWARDS.views,
    durationSeconds: 20,
    youtubeId: 'M7lc1UVf-VE',
    url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    description: 'شاهد العرض الرسمي لمدة 20 ثانية على الأقل لكسب نقاط المشاهدة مباشرة.',
    accentFrom: '#1f2937',
    accentTo: '#991b1b',
  },
  {
    id: 'starter_view_2',
    title: 'فيلم قصير عالي الدقة لاختبار جودة المشاهدة',
    channel: 'Blender Foundation',
    type: 'views',
    reward: SERVICE_REWARDS.views,
    durationSeconds: 20,
    youtubeId: 'aqz-KE-bpKQ',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    description: 'شاهد الفيديو المدمج لمدة 20 ثانية وأضف نقاط المشاهدة إلى رصيدك.',
    accentFrom: '#0f172a',
    accentTo: '#1d4ed8',
  },
  {
    id: 'starter_like_1',
    title: 'مقدمة صناعة المحتوى المرئي وتحسين التفاعل',
    channel: 'أكاديمية يوتيوب',
    type: 'likes',
    reward: SERVICE_REWARDS.likes,
    durationSeconds: 20,
    youtubeId: 'M7lc1UVf-VE',
    url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    description: 'شاهد الفيديو لمدة 20 ثانية ثم ضع إعجاباً على يوتيوب وأكّد لكسب نقاط المهمة.',
    accentFrom: '#18181b',
    accentTo: '#0f766e',
  },
  {
    id: 'starter_like_2',
    title: 'تحسين الصوت والإضاءة لتسريع نمو المشاهدات',
    channel: 'Blender Open Movies',
    type: 'likes',
    reward: SERVICE_REWARDS.likes,
    durationSeconds: 20,
    youtubeId: 'aqz-KE-bpKQ',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    description: 'شاهد المقطع لمدة 20 ثانية وادعمه بإعجابك لتحصل على نقاط المهمة فوراً.',
    accentFrom: '#1e1b4b',
    accentTo: '#b45309',
  },
  {
    id: 'starter_sub_1',
    title: 'قناة YouTube Creators الرسمية',
    channel: 'YouTube Creators',
    type: 'subs',
    reward: SERVICE_REWARDS.subs,
    durationSeconds: 0,
    youtubeId: '',
    url: 'https://www.youtube.com/@YouTubeCreators',
    description: 'نصائح رسمية وتحديثات مستمرة لنمو قنوات صناع المحتوى.',
    subscribersLabel: 'قناة رسمية',
    accentFrom: '#991b1b',
    accentTo: '#dc2626',
  },
  {
    id: 'starter_sub_2',
    title: 'قناة Blender للمصممين وصناع الفيديو',
    channel: 'Blender',
    type: 'subs',
    reward: SERVICE_REWARDS.subs,
    durationSeconds: 0,
    youtubeId: '',
    url: 'https://www.youtube.com/@BlenderOfficial',
    description: 'شروحات ثلاثية الأبعاد ومؤثرات بصرية مفتوحة المصدر.',
    subscribersLabel: 'مجتمع إبداعي',
    accentFrom: '#1d4ed8',
    accentTo: '#0284c7',
  },
];
