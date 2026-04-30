exports.handler = async function(event) {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      },
      body: ''
    };
  }

  try {
    const { text } = JSON.parse(event.body);
    if (!text) throw new Error('text required');

    const result = analyzeArticle(text);

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      },
      body: JSON.stringify(result)
    };
  } catch(e) {
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ error: e.message })
    };
  }
};

function analyzeArticle(text) {
  const lower = text.toLowerCase();

  // 기사 유형 판단
  const type = classifyType(lower);

  // 사이트 우선순위
  const sitePriority = getSitePriority(type);

  // 키워드 추출
  const keywords = extractKeywords(text);

  // 사이트별 검색어 생성
  const searchTerms = generateSearchTerms(type, keywords);

  // 검색 URL 생성
  const searchLinks = generateSearchLinks(searchTerms);

  return {
    type,
    typeName: getTypeName(type),
    strategy: getStrategy(type),
    keywords,
    sitePriority,
    searchTerms,
    searchLinks,
    passRules: getPassRules(type),
    failRules: getFailRules(type),
    cropGuide: getCropGuide(type)
  };
}

function classifyType(text) {
  const scores = {
    news: 0,      // 정보형(실사 뉴스)
    person: 0,    // 인물/스토리형
    scene: 0,     // 현장형
    concept: 0,   // 개념형
    mood: 0       // 분위기형
  };

  // 정보형 키워드
  const newsKw = ['정치','외교','경제','무역','협정','정부','대통령','의회','선거','summit','election','president','minister','policy','trade','sanction','agreement','diplomat','congress','senate'];
  // 인물/스토리형
  const personKw = ['star','celebrity','player','athlete','champion','winner','hero','cat','dog','animal','인물','선수','챔피언','스타','동물'];
  // 현장형
  const sceneKw = ['fire','flood','earthquake','protest','rally','disaster','accident','explosion','재난','화재','홍수','지진','시위','집회','사고','현장'];
  // 개념형
  const conceptKw = ['ai','artificial intelligence','climate','technology','science','research','study','data','digital','robot','space','environment','기후','과학','연구','기술','데이터','환경','우주','디지털'];
  // 분위기형
  const moodKw = ['festival','culture','travel','food','lifestyle','music','art','fashion','season','trend','축제','문화','여행','음식','라이프','음악','예술','패션','계절','트렌드'];

  newsKw.forEach(k => { if (text.includes(k)) scores.news += 2; });
  personKw.forEach(k => { if (text.includes(k)) scores.person += 2; });
  sceneKw.forEach(k => { if (text.includes(k)) scores.scene += 3; });
  conceptKw.forEach(k => { if (text.includes(k)) scores.concept += 2; });
  moodKw.forEach(k => { if (text.includes(k)) scores.mood += 2; });

  return Object.entries(scores).sort((a,b) => b[1]-a[1])[0][0];
}

function getTypeName(type) {
  const map = {
    news: '정보형(실사 뉴스)',
    person: '인물/스토리형',
    scene: '현장형',
    concept: '개념형',
    mood: '분위기형'
  };
  return map[type];
}

function getStrategy(type) {
  const map = {
    news: '실제 사건/인물/장소가 핵심 → 실사 뉴스컷 우선',
    person: '특정 인물/동물이 중심 → 인물 맥락컷 우선',
    scene: '사건 현장성이 메시지 → 현장 실사 우선',
    concept: '추상 개념/트렌드 → 개념형 스톡 + 인포그래픽',
    mood: '문화/라이프스타일 톤 → 분위기 연출컷 우선'
  };
  return map[type];
}

function getSitePriority(type) {
  const map = {
    news:    ['Newsis', 'Getty Images', 'iClickArt'],
    person:  ['Getty Images', 'Newsis', 'iClickArt'],
    scene:   ['Newsis', 'Getty Images'],
    concept: ['Getty Images', 'iClickArt'],
    mood:    ['iClickArt', 'Getty Images']
  };
  return map[type];
}

function extractKeywords(text) {
  // 불용어 제거 후 주요 명사 추출 (간단 버전)
  const stopwords = ['the','a','an','is','are','was','were','be','been','being','have','has','had','do','does','did','will','would','could','should','may','might','shall','can','need','dare','ought','used','to','of','in','for','on','with','at','by','from','as','into','through','during','before','after','above','below','between','each','more','most','other','some','such','than','too','very','just','but','and','or','so','yet','both','either','neither','nor','not','only','own','same','then','that','this','these','those','until','while','although','because','since','unless','however','therefore','also','thus','hence','instead','meanwhile','otherwise','nevertheless','nonetheless'];

  const words = text
    .replace(/[^a-zA-Z가-힣\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2)
    .filter(w => !stopwords.includes(w.toLowerCase()))
    .slice(0, 50);

  // 빈도 계산
  const freq = {};
  words.forEach(w => {
    const k = w.toLowerCase();
    freq[k] = (freq[k] || 0) + 1;
  });

  return Object.entries(freq)
    .sort((a,b) => b[1]-a[1])
    .slice(0, 5)
    .map(([w]) => w);
}

function generateSearchTerms(type, keywords) {
  const top = keywords.slice(0, 3).join(' ');
  const alt = keywords.slice(0, 2).join(' ');

  const templates = {
    news: {
      newsis: {
        basic: [keywords[0] || top, `${keywords[0]} 현장`, `${keywords[0]} 관련`],
        alt: [keywords[1] || alt, `${keywords[1]} 사진`]
      },
      getty: {
        basic: [top, `${keywords[0]} news`, `${keywords[0]} press`],
        alt: [alt, `${keywords[0]} editorial`]
      },
      iclickart: {
        basic: [`${keywords[0]} 아이콘`, `뉴스 배경`, `정보 그래픽`],
        alt: [`글로벌 배경`, `세계 지도`]
      }
    },
    person: {
      newsis: {
        basic: [keywords[0] || top, `${keywords[0]} 인물`, `${keywords[0]} 포토`],
        alt: [alt, `${keywords[0]} 활동`]
      },
      getty: {
        basic: [top, `${keywords[0]} portrait`, `${keywords[0]} action`],
        alt: [alt, `${keywords[0]} lifestyle`]
      },
      iclickart: {
        basic: [`${keywords[0]} 캐릭터`, `인물 일러스트`, `스포츠 아이콘`],
        alt: [`청소년 인물`, `활동 배경`]
      }
    },
    scene: {
      newsis: {
        basic: [keywords[0] || top, `${keywords[0]} 현장`, `${keywords[0]} 사고`],
        alt: [alt, `${keywords[0]} 상황`]
      },
      getty: {
        basic: [top, `${keywords[0]} scene`, `${keywords[0]} breaking`],
        alt: [alt, `${keywords[0]} emergency`]
      },
      iclickart: {
        basic: [`재난 아이콘`, `경고 그래픽`, `뉴스 배경`],
        alt: [`위험 표시`, `알림 아이콘`]
      }
    },
    concept: {
      newsis: {
        basic: [keywords[0] || top, `${keywords[0]} 연구`, `${keywords[0]} 기술`],
        alt: [alt, `${keywords[0]} 동향`]
      },
      getty: {
        basic: [top, `${keywords[0]} concept`, `${keywords[0]} technology`],
        alt: [`${keywords[0]} illustration`, `${keywords[0]} infographic`]
      },
      iclickart: {
        basic: [`${keywords[0]} 아이콘`, `${keywords[0]} 배경`, `테크 그래픽`],
        alt: [`개념 일러스트`, `디지털 배경`]
      }
    },
    mood: {
      newsis: {
        basic: [keywords[0] || top, `${keywords[0]} 문화`, `${keywords[0]} 행사`],
        alt: [alt, `${keywords[0]} 풍경`]
      },
      getty: {
        basic: [top, `${keywords[0]} lifestyle`, `${keywords[0]} culture`],
        alt: [`${keywords[0]} atmosphere`, `${keywords[0]} mood`]
      },
      iclickart: {
        basic: [`${keywords[0]} 배경`, `${keywords[0]} 일러스트`, `분위기 그래픽`],
        alt: [`라이프스타일 배경`, `계절 일러스트`]
      }
    }
  };

  return templates[type] || templates.news;
}

function generateSearchLinks(terms) {
  const encode = q => encodeURIComponent(q);

  return {
    newsis: {
      label: 'Prime Newsis',
      links: terms.newsis.basic.map(q => ({
        query: q,
        url: `https://newsis.com/search/?q=${encode(q)}`
      }))
    },
    getty: {
      label: 'Getty Images Korea',
      links: terms.getty.basic.map(q => ({
        query: q,
        url: `https://www.gettyimages.kr/search/2/image?phrase=${encode(q)}`
      }))
    },
    iclickart: {
      label: 'iClickArt',
      links: terms.iclickart.basic.map(q => ({
        query: q,
        url: `https://www.iclickart.co.kr/search/search_photo.asp?sWord=${encode(q)}`
      }))
    }
  };
}

function getPassRules(type) {
  const common = ['기사 핵심이 한눈에 읽히는 컷', '맥락이 보이는 장면컷'];
  const map = {
    news: [...common, '실제 인물/장소가 담긴 실사컷'],
    person: [...common, '인물 맥락이 살아있는 컷'],
    scene: [...common, '현장감이 느껴지는 실사컷'],
    concept: [...common, '개념을 직관적으로 표현한 컷'],
    mood: [...common, '분위기와 톤이 맞는 컷']
  };
  return map[type];
}

function getFailRules(type) {
  const common = ['과한 스톡 포즈/미소컷', '맥락 없는 단독 클로즈업'];
  const map = {
    news: [...common, '추상 그래픽을 메인으로 사용'],
    person: [...common, '인물 없는 배경컷'],
    scene: [...common, '현장감 없는 연출컷'],
    concept: [...common, '실사 뉴스컷 단독 사용'],
    mood: [...common, '딱딱한 비즈니스 스톡컷']
  };
  return map[type];
}

function getCropGuide(type) {
  const map = {
    news: { ratio: '가로형 우선', position: '인물/오브젝트 중앙 또는 좌측', margin: '우측 여백', placement: '헤드라인용' },
    person: { ratio: '가로형 또는 정사각형', position: '인물 중앙', margin: '상하 여백', placement: '헤드라인용' },
    scene: { ratio: '가로형 와이드', position: '현장 전체', margin: '최소화', placement: '헤드라인용' },
    concept: { ratio: '가로형 또는 정사각형', position: '오브젝트 중앙', margin: '좌측 여백', placement: '본문용/서브용' },
    mood: { ratio: '가로형', position: '분위기 연출 중심', margin: '여유있게', placement: '헤드라인용 또는 서브용' }
  };
  return map[type];
}
