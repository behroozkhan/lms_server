import React from 'react';

function CustumLogo() {
    ;
    return <h3>
        <img style={{width:'70px',objectFit:'cover'}} src="https://bbsul.edu.pk/academics/assets/image/bbsul.png" alt="bbsul_logo" />
    </h3>
};

export const components = {
    Logo: CustumLogo,
}