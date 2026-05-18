window.addEventListener("DOMContentLoaded", () => {

  const joinBtn = document.getElementById("joinBtn");

  joinBtn.addEventListener("click", () => {

    const name = document.getElementById("name").value || "Player";
    const color = document.getElementById("color").value;

    // redirect to game WITH data
    window.location.href =
      `game.html?name=${encodeURIComponent(name)}&color=${encodeURIComponent(color)}`;
  });

});