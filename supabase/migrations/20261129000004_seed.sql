insert into public.classes (day, time, type, title, subtitle, curriculum, total_steps, current_step, capacity, enrolled, sort_order, parent_code, fee_every) values
('수요일', '오후 7시', '초등탐구', '왜 세계의 절반은 굶주리나',
 '독서연계 인문 탐구반 · 세계 식량 불평등을 중심으로 질문을 확장하는 수업',
 array['책의 핵심 문제의식을 이해하고 식량 불평등의 구조를 파악합니다.','자료 읽기와 토론을 통해 원인과 대안을 비교합니다.','탐구노트와 보고서 형식으로 생각을 정리합니다.'],
 9, 3, null, 0, 1, '9001', 4),
('금요일', '오후 7시', '초등탐구', '평균의 종말',
 '독서연계 인문 탐구반 · 개인화 시대의 사고 전환과 자기 이해를 돕는 수업',
 array['평균과 개별성의 개념을 사례 중심으로 이해합니다.','나에게 맞는 학습 방식과 강점을 언어로 표현해 봅니다.','읽기-토론-쓰기 흐름으로 사고력을 구조화합니다.'],
 9, 1, null, 0, 2, '9002', 4),
('토요일', '오전 10시', '중등탐구', 'AGI, 천사인가 악마인가?',
 '독서연계 자연 탐구반 · AI의 미래를 과학과 윤리 관점에서 다루는 수업',
 array['인공지능과 AGI의 개념을 기초부터 이해합니다.','기술 발전의 장점과 위험 요소를 찬반 토론으로 정리합니다.','미래 사회 변화에 대한 주제탐구 보고서로 확장합니다.'],
 9, 0, null, 0, 3, '9003', 4),
('토요일', '오후 2시', '중등탐구', '경제학의 역사',
 '독서연계 인문 탐구반 · 경제 개념이 시대마다 어떻게 발전했는지 살펴보는 수업',
 array['시대별 경제사상과 주요 개념의 흐름을 이해합니다.','책과 사례를 연결해 경제 개념이 어떻게 형성되었는지 정리합니다.','설명형 글쓰기와 발표 훈련으로 사고를 표현합니다.'],
 9, 0, null, 0, 4, '9004', 4),
('토요일', '오후 5시', '중등탐구', '생명공학 DNA',
 '교과탐구반 · 유전공학과 생명과학의 핵심 개념을 교과와 연결하는 수업',
 array['DNA, 유전자, 생명공학 기초 개념을 정확히 이해합니다.','교과 개념과 실제 사례를 연결해 심화 탐구를 진행합니다.','수행평가형 보고서와 발표 주제로 확장해 봅니다.'],
 9, 0, null, 0, 5, '9005', 4);

-- 학부모 코드는 저장소에 넣지 않고, 적용할 때 반마다 무작위 4자리를 배정한다(서로 겹치지 않음).
do $$
declare
  r record;
  c text;
begin
  for r in select id from public.classes loop
    loop
      c := lpad((floor(random() * 10000))::int::text, 4, '0');
      exit when not exists (select 1 from public.classes where parent_code = c);
    end loop;
    update public.classes set parent_code = c where id = r.id;
  end loop;
end;
$$;

insert into public.courses (name) select title from public.classes order by sort_order;
update public.classes c set course_id = co.id from public.courses co where co.name = c.title;

insert into public.notice_blocks (title, body, is_fee, sort_order) values
('수업료 안내', '▪️수업료 안내: 이번 차시로 수업료 납부 시기가 되었습니다. (계좌·금액은 관리자 화면 [공지 저장소]에서 고쳐 주세요)', true, 1);
