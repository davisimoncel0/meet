// Landing page logic
document.addEventListener('DOMContentLoaded', () => {
  const btnCreate = document.getElementById('btn-create');
  const btnJoin = document.getElementById('btn-join');
  const roomCodeInput = document.getElementById('room-code');
  const createNameInput = document.getElementById('create-name');
  const joinNameInput = document.getElementById('join-name');

  // Create a new meeting
  btnCreate.addEventListener('click', async () => {
    const name = createNameInput.value.trim() || 'Anônimo';
    btnCreate.disabled = true;
    btnCreate.textContent = 'Criando...';

    try {
      const res = await fetch('/api/create-room');
      const { roomId } = await res.json();
      sessionStorage.setItem('meetflow-username', name);
      window.location.href = `/room/${roomId}`;
    } catch (err) {
      console.error('Failed to create room:', err);
      btnCreate.disabled = false;
      btnCreate.textContent = 'Criar Reunião';
    }
  });

  // Join existing meeting
  btnJoin.addEventListener('click', () => {
    const code = roomCodeInput.value.trim();
    const name = joinNameInput.value.trim() || 'Anônimo';

    if (!code) {
      roomCodeInput.style.borderColor = '#EF4444';
      roomCodeInput.focus();
      setTimeout(() => {
        roomCodeInput.style.borderColor = '';
      }, 2000);
      return;
    }

    sessionStorage.setItem('meetflow-username', name);
    window.location.href = `/room/${code}`;
  });

  // Enter key to join
  roomCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      btnJoin.click();
    }
  });

  // Animate cards on scroll
  const cards = document.querySelectorAll('.action-card, .feature');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'translateY(0)';
      }
    });
  }, { threshold: 0.1 });

  cards.forEach(card => {
    card.style.opacity = '0';
    card.style.transform = 'translateY(20px)';
    card.style.transition = 'opacity 0.6s ease, transform 0.6s ease';
    observer.observe(card);
  });
});
