process.env.NODE_ENV = 'development';

import { createElement, useEffect, useRef, useState } from 'react';

/**
 * dataTransfer.types에 'Files'가 포함되는지 확인한다.
 * DOMStringList와 배열 모두 지원한다.
 */
export function hasFiles(dataTransfer) {
  if (!dataTransfer || !dataTransfer.types) {
    return false;
  }
  const types = dataTransfer.types;
  if (typeof types.contains === 'function') {
    return types.contains('Files');
  }
  return Array.from(types).includes('Files');
}

/**
 * accept 항목(확장자 또는 MIME)과 파일이 맞는지 검사한다.
 * - '.png' → 확장자
 * - 'image/png' → 정확한 MIME
 * - 'image/*' → MIME 타입 와일드카드
 */
export function matchesAccept(file, accept) {
  if (!accept || accept.length === 0) {
    return true;
  }
  const fileName = file.name || '';
  const fileType = (file.type || '').toLowerCase();
  const lowerName = fileName.toLowerCase();
  return accept.some((item) => {
    const token = String(item).trim().toLowerCase();
    if (!token) {
      return false;
    }
    if (token.startsWith('.')) {
      return lowerName.endsWith(token);
    }
    if (token.endsWith('/*')) {
      const prefix = token.slice(0, -1);
      return fileType.startsWith(prefix);
    }
    return fileType === token;
  });
}

/**
 * 드롭 파일을 accept / maxSizeBytes / maxFiles 기준으로 검증한다.
 * 하나라도 거부되면 accepted는 비우고 rejections만 채운다.
 */
export function validateDroppedFiles(fileList, options = {}) {
  const accept = options.accept ?? [];
  const maxSizeBytes = options.maxSizeBytes ?? Infinity;
  const maxFiles = options.maxFiles ?? Infinity;
  const files = Array.from(fileList || []);
  const rejections = [];
  if (files.length === 0) {
    return { accepted: [], rejections: [{ reason: 'empty', message: 'dropped file list is empty' }] };
  }
  if (files.length > maxFiles) {
    rejections.push({
      reason: 'count',
      message: `too many files: ${files.length} > ${maxFiles}`,
      count: files.length,
      maxFiles,
    });
    return { accepted: [], rejections };
  }
  for (const file of files) {
    if (!matchesAccept(file, accept)) {
      rejections.push({
        reason: 'type',
        fileName: file.name,
        fileType: file.type,
        message: `type not allowed: ${file.name} (${file.type || 'unknown'})`,
      });
      continue;
    }
    if (typeof file.size === 'number' && file.size > maxSizeBytes) {
      rejections.push({
        reason: 'size',
        fileName: file.name,
        fileSize: file.size,
        maxSizeBytes,
        message: `file too large: ${file.name} (${file.size} > ${maxSizeBytes})`,
      });
    }
  }
  if (rejections.length > 0) {
    return { accepted: [], rejections };
  }
  return { accepted: files, rejections: [] };
}

function zoneChildren(label) {
  return [
    createElement('span', { key: 'child-span', 'data-testid': 'child-span' }, label),
    createElement('p', { key: 'child-p', 'data-testid': 'child-p' }, 'nested paragraph'),
  ];
}

function readFilesFromEvent(event) {
  const transfer = event.dataTransfer;
  if (!transfer) {
    return [];
  }
  if (transfer.files && transfer.files.length > 0) {
    return Array.from(transfer.files);
  }
  return [];
}

/**
 * 실패 1: boolean isDragging만 토글한다.
 * 자식으로 들어가면 dragenter(child) → dragleave(parent)로 깜빡이며 false가 된다.
 */
export function BooleanDragZone({ label = 'BooleanDragZone' } = {}) {
  const [isDragging, setIsDragging] = useState(false);
  return createElement(
    'div',
    {
      'data-testid': 'drop-zone',
      'data-design': 'boolean',
      'data-dragging': String(isDragging),
      onDragEnter: () => {
        setIsDragging(true);
      },
      onDragLeave: () => {
        setIsDragging(false);
      },
      onDragOver: (event) => {
        event.preventDefault();
      },
      onDrop: (event) => {
        event.preventDefault();
        setIsDragging(false);
      },
    },
    zoneChildren(label)
  );
}

/**
 * 실패 2: onDragOver에서 preventDefault를 호출하지 않는다.
 * defaultPrevented === false면 브라우저가 드롭을 허용하지 않고 기본 탐색/열기 동작을 탄다.
 */
export function NoPreventDefaultDropZone({ label = 'NoPreventDefaultDropZone' } = {}) {
  const [isDragging, setIsDragging] = useState(false);
  const [lastDropPrevented, setLastDropPrevented] = useState(null);
  const [lastOverPrevented, setLastOverPrevented] = useState(null);
  return createElement(
    'div',
    {
      'data-testid': 'drop-zone',
      'data-design': 'no-prevent-default',
      'data-dragging': String(isDragging),
      'data-over-prevented': lastOverPrevented === null ? 'unknown' : String(lastOverPrevented),
      'data-drop-prevented': lastDropPrevented === null ? 'unknown' : String(lastDropPrevented),
      onDragEnter: () => {
        setIsDragging(true);
      },
      onDragLeave: () => {
        setIsDragging(false);
      },
      onDragOver: (event) => {
        setLastOverPrevented(event.defaultPrevented);
      },
      onDrop: (event) => {
        setLastDropPrevented(event.defaultPrevented);
        setIsDragging(false);
      },
    },
    zoneChildren(label)
  );
}

/**
 * 실패 3: depth 카운터를 쓰지만 drop에서 리셋하지 않고 0 미만으로 내려간다.
 * 중첩 drop 후 isDragging이 true에 고정되거나, 예상치 못한 dragleave로 depth가 -1이 된다.
 */
export function CounterNoDropResetZone({ label = 'CounterNoDropResetZone' } = {}) {
  const depthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [depth, setDepth] = useState(0);
  const [files, setFiles] = useState([]);
  function syncDepth() {
    setDepth(depthRef.current);
  }
  return createElement(
    'div',
    {
      'data-testid': 'drop-zone',
      'data-design': 'counter-no-reset',
      'data-dragging': String(isDragging),
      'data-depth': String(depth),
      'data-file-count': String(files.length),
      onDragEnter: () => {
        depthRef.current += 1;
        syncDepth();
        if (depthRef.current === 1) {
          setIsDragging(true);
        }
      },
      onDragLeave: () => {
        depthRef.current -= 1;
        syncDepth();
        if (depthRef.current === 0) {
          setIsDragging(false);
        }
      },
      onDragOver: (event) => {
        event.preventDefault();
      },
      onDrop: (event) => {
        event.preventDefault();
        setFiles(readFilesFromEvent(event));
        // depthRef를 리셋하지 않음 → 중첩 drop 후 isDragging이 true로 남음
      },
    },
    zoneChildren(label)
  );
}

/**
 * 실패 4: 파일 여부와 MIME/확장자/크기/개수를 검증하지 않는다.
 * text/plain 드래그에도 활성화되고, 잘못된 파일을 받아 기존 상태를 덮어쓴다.
 */
export function UnvalidatedDropZone({ label = 'UnvalidatedDropZone' } = {}) {
  const [isDragging, setIsDragging] = useState(false);
  const [files, setFiles] = useState([]);
  return createElement(
    'div',
    {
      'data-testid': 'drop-zone',
      'data-design': 'unvalidated',
      'data-dragging': String(isDragging),
      'data-file-count': String(files.length),
      'data-file-names': files.map((file) => file.name).join(','),
      onDragEnter: () => {
        setIsDragging(true);
      },
      onDragLeave: () => {
        setIsDragging(false);
      },
      onDragOver: (event) => {
        event.preventDefault();
      },
      onDrop: (event) => {
        event.preventDefault();
        setIsDragging(false);
        setFiles(readFilesFromEvent(event));
      },
    },
    zoneChildren(label)
  );
}

/**
 * 성공 설계: Files 확인, depth 클램프, preventDefault+dropEffect,
 * drop/dragend/blur 리셋, accept/크기/개수 검증, 거부 시 기존 파일 유지.
 */
export function SafeDropZone({
  label = 'SafeDropZone',
  accept = [],
  maxSizeBytes = Infinity,
  maxFiles = Infinity,
  disabled = false,
} = {}) {
  const depthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [depth, setDepth] = useState(0);
  const [files, setFiles] = useState([]);
  const [rejections, setRejections] = useState([]);
  const [lastDropEffect, setLastDropEffect] = useState(null);
  function resetDragState() {
    depthRef.current = 0;
    setDepth(0);
    setIsDragging(false);
  }
  useEffect(() => {
    function handleBlur() {
      resetDragState();
    }
    function handleDragEnd() {
      resetDragState();
    }
    window.addEventListener('blur', handleBlur);
    window.addEventListener('dragend', handleDragEnd);
    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('dragend', handleDragEnd);
    };
  }, []);
  return createElement(
    'div',
    {
      'data-testid': 'drop-zone',
      'data-design': 'safe',
      'data-dragging': String(isDragging),
      'data-depth': String(depth),
      'data-file-count': String(files.length),
      'data-file-names': files.map((file) => file.name).join(','),
      'data-rejection-count': String(rejections.length),
      'data-rejection-reasons': rejections.map((item) => item.reason).join(','),
      'data-drop-effect': lastDropEffect === null ? 'unknown' : String(lastDropEffect),
      'data-disabled': String(Boolean(disabled)),
      onDragEnter: (event) => {
        if (disabled || !hasFiles(event.dataTransfer)) {
          return;
        }
        depthRef.current += 1;
        setDepth(depthRef.current);
        if (depthRef.current === 1) {
          setIsDragging(true);
        }
      },
      onDragLeave: (event) => {
        if (disabled || !hasFiles(event.dataTransfer)) {
          return;
        }
        depthRef.current = Math.max(0, depthRef.current - 1);
        setDepth(depthRef.current);
        if (depthRef.current === 0) {
          setIsDragging(false);
        }
      },
      onDragOver: (event) => {
        const fileDrag = hasFiles(event.dataTransfer);
        if (disabled || !fileDrag) {
          if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'none';
            setLastDropEffect('none');
          }
          return;
        }
        event.preventDefault();
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = 'copy';
          setLastDropEffect('copy');
        }
      },
      onDrop: (event) => {
        event.preventDefault();
        resetDragState();
        if (disabled || !hasFiles(event.dataTransfer)) {
          return;
        }
        const result = validateDroppedFiles(event.dataTransfer.files, {
          accept,
          maxSizeBytes,
          maxFiles,
        });
        if (result.rejections.length > 0) {
          setRejections(result.rejections);
          return;
        }
        setRejections([]);
        setFiles(result.accepted);
      },
    },
    zoneChildren(label)
  );
}

export const designs = {
  BooleanDragZone,
  NoPreventDefaultDropZone,
  CounterNoDropResetZone,
  UnvalidatedDropZone,
  SafeDropZone,
};
