console.log("JavaScript carregado!");

const btn_entrar = document.getElementById("btn_entrar");
const email = document.getElementById("email").value;
const pass = document.getElementById("password").value;

btn_entrar.addEventListener("click", function(event) {
    event.preventDefault();

    if(email.trim() === "" || pass.trim() === ""){
        alert("Todos os campos devem ser preenchidos!");
    }else{
        fetch('api/login', {
            method: 'POST',
            headers: {'Content-Type' : 'application/json'},
            body: JSON.stringify({email, pass})
        })
    }
})